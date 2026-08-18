import { Injectable, NotFoundException } from '@nestjs/common';
import {
  addBillingPeriod,
  BUNDLE_TIER_CATALOG,
  priceForTier,
} from '../domain/subscription-bundle.entity';
import { SubscriptionBundleRepository } from '../repositories/subscription-bundle.repository';
import { CreateSubscriptionDto } from '../dto/create-subscription.dto';

@Injectable()
export class SubscriptionsService {
  constructor(
    private readonly bundleRepository: SubscriptionBundleRepository,
  ) {}

  async create(userId: string, dto: CreateSubscriptionDto) {
    const catalogEntry = BUNDLE_TIER_CATALOG[dto.tier];
    const startDate = new Date();
    const periodEnd = addBillingPeriod(startDate, dto.billingCycle);

    const bundle = await this.bundleRepository.create({
      userId,
      tier: dto.tier,
      billingCycle: dto.billingCycle,
      maxMessages: catalogEntry.maxMessages,
      price: priceForTier(dto.tier, dto.billingCycle),
      startDate,
      endDate: periodEnd,
      renewalDate: periodEnd,
      autoRenew: dto.autoRenew ?? true,
    });

    return bundle.toPublic();
  }

  async list(userId: string) {
    const bundles = await this.bundleRepository.findByUser(userId);
    return bundles.map((bundle) => bundle.toPublic());
  }

  async setAutoRenew(userId: string, bundleId: string, autoRenew: boolean) {
    const bundle = await this.bundleRepository.setAutoRenew(
      bundleId,
      userId,
      autoRenew,
    );
    if (!bundle) {
      throw new NotFoundException('Subscription bundle not found');
    }
    return bundle.toPublic();
  }

  async cancel(userId: string, bundleId: string) {
    const bundle = await this.bundleRepository.cancel(bundleId, userId);
    if (!bundle) {
      throw new NotFoundException('Subscription bundle not found');
    }
    return bundle.toPublic();
  }

  getCatalog() {
    return BUNDLE_TIER_CATALOG;
  }
}
