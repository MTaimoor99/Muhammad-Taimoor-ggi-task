import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  BillingCycle,
  BundleTier,
  SubscriptionBundle,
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

  /** Toggles auto-renew, scoped to the owning user. Null if not found/owned. */
  async setAutoRenew(
    id: string,
    userId: string,
    autoRenew: boolean,
  ): Promise<SubscriptionBundle | null> {
    const result = await this.prisma.subscriptionBundle.updateMany({
      where: { id, userId },
      data: { autoRenew },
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
