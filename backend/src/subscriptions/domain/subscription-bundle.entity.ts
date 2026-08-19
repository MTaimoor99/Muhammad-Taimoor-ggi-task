export type BundleTier = 'Basic' | 'Pro' | 'Enterprise';
export type BillingCycle = 'Monthly' | 'Yearly';

/** Sentinel for "no cap" (Enterprise), so the column stays a plain Int. */
export const UNLIMITED_MESSAGES = -1;

export interface TierCatalogEntry {
  maxMessages: number;
  monthlyPrice: number;
  yearlyPrice: number;
}

export const BUNDLE_TIER_CATALOG: Record<BundleTier, TierCatalogEntry> = {
  Basic: { maxMessages: 10, monthlyPrice: 9, yearlyPrice: 90 },
  Pro: { maxMessages: 100, monthlyPrice: 29, yearlyPrice: 290 },
  Enterprise: {
    maxMessages: UNLIMITED_MESSAGES,
    monthlyPrice: 99,
    yearlyPrice: 990,
  },
};

export function priceForTier(
  tier: BundleTier,
  billingCycle: BillingCycle,
): number {
  const entry = BUNDLE_TIER_CATALOG[tier];
  return billingCycle === 'Monthly' ? entry.monthlyPrice : entry.yearlyPrice;
}

export function addBillingPeriod(date: Date, billingCycle: BillingCycle): Date {
  const result = new Date(date);
  if (billingCycle === 'Monthly') {
    result.setUTCMonth(result.getUTCMonth() + 1);
  } else {
    result.setUTCFullYear(result.getUTCFullYear() + 1);
  }
  return result;
}

/** Chance a simulated renewal payment fails. See README > Assumptions. */
export const PAYMENT_FAILURE_RATE = 0.15;

export type BillingOutcome = 'RENEWED' | 'PAYMENT_FAILED' | 'LAPSED';

/**
 * Decides what happens to a bundle at its renewalDate. `randomRoll` is
 * injected (rather than calling Math.random() internally) so the decision
 * stays a pure, deterministically-testable function.
 */
export function decideBillingOutcome(
  bundle: SubscriptionBundle,
  randomRoll: number,
): BillingOutcome {
  if (!bundle.autoRenew) {
    return 'LAPSED';
  }
  return randomRoll < PAYMENT_FAILURE_RATE ? 'PAYMENT_FAILED' : 'RENEWED';
}

/** Higher tiers are drawn down before lower ones, regardless of quota left. */
const TIER_PRIORITY: Record<BundleTier, number> = {
  Basic: 0,
  Pro: 1,
  Enterprise: 2,
};

/**
 * Picks which bundle a message should be deducted from, per the
 * tier-priority rule documented under Assumptions in the root README: a
 * higher tier is always drawn down before a lower one — Enterprise before
 * Pro before Basic — even if the lower tier happens to have more quota
 * left. A lower tier only gets used once every higher tier the user holds
 * is exhausted. Ties within the same tier are broken by the most recently
 * created bundle. Returns null if none of the given bundles currently
 * have room.
 */
export function selectBundleForConsumption(
  bundles: SubscriptionBundle[],
  now: Date = new Date(),
): SubscriptionBundle | null {
  const usable = bundles.filter((bundle) => bundle.isUsable(now));
  if (usable.length === 0) {
    return null;
  }

  return usable.reduce((best, candidate) => {
    if (TIER_PRIORITY[candidate.tier] !== TIER_PRIORITY[best.tier]) {
      return TIER_PRIORITY[candidate.tier] > TIER_PRIORITY[best.tier]
        ? candidate
        : best;
    }
    return candidate.startDate > best.startDate ? candidate : best;
  });
}

export class SubscriptionBundle {
  constructor(
    public readonly id: string,
    public readonly tier: BundleTier,
    public readonly billingCycle: BillingCycle,
    public readonly maxMessages: number,
    public readonly usedMessages: number,
    public readonly price: number,
    public readonly startDate: Date,
    public readonly endDate: Date,
    public readonly renewalDate: Date,
    public readonly autoRenew: boolean,
    public readonly isActive: boolean,
    public readonly cancelledAt: Date | null,
  ) {}

  remainingQuota(): number {
    return this.maxMessages === UNLIMITED_MESSAGES
      ? Infinity
      : this.maxMessages - this.usedMessages;
  }

  isUsable(now: Date = new Date()): boolean {
    return this.isActive && this.endDate >= now && this.remainingQuota() > 0;
  }

  toPublic() {
    return {
      id: this.id,
      tier: this.tier,
      billingCycle: this.billingCycle,
      maxMessages: this.maxMessages,
      usedMessages: this.usedMessages,
      remainingMessages:
        this.maxMessages === UNLIMITED_MESSAGES ? null : this.remainingQuota(),
      price: this.price,
      startDate: this.startDate,
      endDate: this.endDate,
      renewalDate: this.renewalDate,
      autoRenew: this.autoRenew,
      isActive: this.isActive,
      cancelledAt: this.cancelledAt,
    };
  }
}
