import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  BillingCycle,
  BundleTier,
  SubscriptionBundle,
  UNLIMITED_MESSAGES,
} from '../domain/subscription-bundle.entity';
import type { SubscriptionBundle as PrismaSubscriptionBundle } from '../../generated/prisma/client';

interface CreateBundleInput {
  userId: string;
  tier: BundleTier;
  billingCycle: BillingCycle;
  maxMessages: number;
  price: number;
  startDate: Date;
  endDate: Date;
  renewalDate: Date;
  autoRenew: boolean;
}

@Injectable()
export class SubscriptionBundleRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateBundleInput): Promise<SubscriptionBundle> {
    const record = await this.prisma.subscriptionBundle.create({
      data: input,
    });
    return this.toDomain(record);
  }

  async findByUser(userId: string): Promise<SubscriptionBundle[]> {
    const records = await this.prisma.subscriptionBundle.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
    return records.map((record) => this.toDomain(record));
  }

  /** Active, not-yet-expired bundles a user could draw quota from. */
  async findActiveByUser(userId: string): Promise<SubscriptionBundle[]> {
    const records = await this.prisma.subscriptionBundle.findMany({
      where: { userId, isActive: true, endDate: { gte: new Date() } },
    });
    return records.map((record) => this.toDomain(record));
  }

  /**
   * Atomically increments usedMessages, only if the bundle still has room
   * (unlimited bundles always succeed). Returns null if it was already
   * exhausted — mirrors UsersRepository.consumeFreeMessage's race-safety.
   */
  async consumeMessage(
    bundle: SubscriptionBundle,
  ): Promise<SubscriptionBundle | null> {
    if (bundle.maxMessages === UNLIMITED_MESSAGES) {
      const updated = await this.prisma.subscriptionBundle.update({
        where: { id: bundle.id },
        data: { usedMessages: { increment: 1 } },
      });
      return this.toDomain(updated);
    }

    const result = await this.prisma.subscriptionBundle.updateMany({
      where: { id: bundle.id, usedMessages: { lt: bundle.maxMessages } },
      data: { usedMessages: { increment: 1 } },
    });
    if (result.count === 0) {
      return null;
    }
    const updated = await this.prisma.subscriptionBundle.findUnique({
      where: { id: bundle.id },
    });
    return updated ? this.toDomain(updated) : null;
  }

  /** Active bundles whose renewal date has passed — due for billing. */
  async findDueForRenewal(now: Date): Promise<SubscriptionBundle[]> {
    const records = await this.prisma.subscriptionBundle.findMany({
      where: { isActive: true, renewalDate: { lte: now } },
    });
    return records.map((record) => this.toDomain(record));
  }

  /** Advances a bundle to its next billing period and resets usage. */
  async renew(
    id: string,
    period: { startDate: Date; endDate: Date; renewalDate: Date },
  ): Promise<SubscriptionBundle> {
    const updated = await this.prisma.subscriptionBundle.update({
      where: { id },
      data: { ...period, usedMessages: 0 },
    });
    return this.toDomain(updated);
  }

  /** Ends a bundle's billing cycle without renewing (history preserved). */
  async deactivate(id: string): Promise<SubscriptionBundle> {
    const updated = await this.prisma.subscriptionBundle.update({
      where: { id },
      data: { isActive: false },
    });
    return this.toDomain(updated);
  }

  /**
   * Toggles auto-renew, scoped to the owning user. Re-enabling clears any
   * prior cancellation (`cancelledAt`), acting as an implicit "un-cancel."
   * Null if not found/owned.
   */
  async setAutoRenew(
    id: string,
    userId: string,
    autoRenew: boolean,
  ): Promise<SubscriptionBundle | null> {
    return this.updateOwned(id, userId, {
      autoRenew,
      ...(autoRenew ? { cancelledAt: null } : {}),
    });
  }

  /**
   * Marks a bundle as cancelled: stops it from renewing and stamps when it
   * happened, but leaves `isActive` and everything else untouched — the
   * bundle keeps working until its current cycle ends naturally via
   * billing (see README > Assumptions > Cancellation). Null if not
   * found/owned.
   */
  async cancel(id: string, userId: string): Promise<SubscriptionBundle | null> {
    return this.updateOwned(id, userId, {
      autoRenew: false,
      cancelledAt: new Date(),
    });
  }

  private async updateOwned(
    id: string,
    userId: string,
    data: { autoRenew?: boolean; cancelledAt?: Date | null },
  ): Promise<SubscriptionBundle | null> {
    const result = await this.prisma.subscriptionBundle.updateMany({
      where: { id, userId },
      data,
    });
    if (result.count === 0) {
      return null;
    }
    const record = await this.prisma.subscriptionBundle.findUnique({
      where: { id },
    });
    return record ? this.toDomain(record) : null;
  }

  private toDomain(record: PrismaSubscriptionBundle): SubscriptionBundle {
    return new SubscriptionBundle(
      record.id,
      record.tier,
      record.billingCycle,
      record.maxMessages,
      record.usedMessages,
      Number(record.price),
      record.startDate,
      record.endDate,
      record.renewalDate,
      record.autoRenew,
      record.isActive,
      record.cancelledAt,
    );
  }
}
