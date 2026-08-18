import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  addBillingPeriod,
  decideBillingOutcome,
} from '../domain/subscription-bundle.entity';
import { SubscriptionBundleRepository } from '../repositories/subscription-bundle.repository';

export interface BillingCycleResult {
  processed: number;
  renewed: number;
  paymentFailed: number;
  lapsed: number;
}

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    private readonly bundleRepository: SubscriptionBundleRepository,
  ) {}

  // Daily at midnight UTC — catches any bundle whose renewalDate has passed.
  @Cron('0 0 * * *', { name: 'run-billing-cycle', timeZone: 'UTC' })
  async handleScheduledBilling(): Promise<void> {
    const result = await this.runBillingCycle();
    this.logger.log(
      `Billing cycle: ${result.processed} due, ${result.renewed} renewed, ` +
        `${result.paymentFailed} payment failed, ${result.lapsed} lapsed`,
    );
  }

  async runBillingCycle(
    random: () => number = Math.random,
  ): Promise<BillingCycleResult> {
    const due = await this.bundleRepository.findDueForRenewal(new Date());
    const result: BillingCycleResult = {
      processed: due.length,
      renewed: 0,
      paymentFailed: 0,
      lapsed: 0,
    };

    for (const bundle of due) {
      const outcome = decideBillingOutcome(bundle, random());

      if (outcome === 'RENEWED') {
        const startDate = bundle.renewalDate;
        const endDate = addBillingPeriod(startDate, bundle.billingCycle);
        await this.bundleRepository.renew(bundle.id, {
          startDate,
          endDate,
          renewalDate: endDate,
        });
        result.renewed += 1;
      } else {
        await this.bundleRepository.deactivate(bundle.id);
        if (outcome === 'PAYMENT_FAILED') {
          result.paymentFailed += 1;
        } else {
          result.lapsed += 1;
        }
      }
    }

    return result;
  }
}
