import {
  decideBillingOutcome,
  PAYMENT_FAILURE_RATE,
  selectBundleForConsumption,
  SubscriptionBundle,
  UNLIMITED_MESSAGES,
} from './subscription-bundle.entity';

function makeBundle(
  overrides: Partial<{
    id: string;
    tier: 'Basic' | 'Pro' | 'Enterprise';
    maxMessages: number;
    usedMessages: number;
    startDate: Date;
    endDate: Date;
    isActive: boolean;
    autoRenew: boolean;
  }> = {},
): SubscriptionBundle {
  const now = new Date('2026-06-15T00:00:00Z');
  return new SubscriptionBundle(
    overrides.id ?? 'bundle-1',
    overrides.tier ?? 'Basic',
    'Monthly',
    overrides.maxMessages ?? 10,
    overrides.usedMessages ?? 0,
    9,
    overrides.startDate ?? now,
    overrides.endDate ?? new Date('2026-07-15T00:00:00Z'),
    new Date('2026-07-15T00:00:00Z'),
    overrides.autoRenew ?? true,
    overrides.isActive ?? true,
    null,
  );
}

describe('selectBundleForConsumption', () => {
  const now = new Date('2026-06-20T00:00:00Z');

  it('returns null when there are no bundles', () => {
    expect(selectBundleForConsumption([], now)).toBeNull();
  });

  it('prefers a higher tier over a lower tier even when the lower tier has more remaining quota', () => {
    const basic = makeBundle({
      id: 'basic',
      tier: 'Basic',
      maxMessages: 10,
      usedMessages: 0,
    }); // 10 remaining
    const pro = makeBundle({
      id: 'pro',
      tier: 'Pro',
      maxMessages: 100,
      usedMessages: 98,
    }); // only 2 remaining, but still the higher tier

    const result = selectBundleForConsumption([basic, pro], now);
    expect(result?.id).toBe('pro');
  });

  it('falls through to a lower tier once every higher tier is exhausted', () => {
    const exhaustedPro = makeBundle({
      id: 'pro',
      tier: 'Pro',
      maxMessages: 100,
      usedMessages: 100,
    }); // 0 remaining
    const basic = makeBundle({
      id: 'basic',
      tier: 'Basic',
      maxMessages: 10,
      usedMessages: 5,
    }); // 5 remaining

    const result = selectBundleForConsumption([exhaustedPro, basic], now);
    expect(result?.id).toBe('basic');
  });

  it('always prefers an unlimited (Enterprise) bundle over a finite one', () => {
    const finite = makeBundle({
      id: 'finite',
      tier: 'Pro',
      maxMessages: 1000,
      usedMessages: 1,
    }); // 999 remaining — huge, but still finite
    const unlimited = makeBundle({
      id: 'unlimited',
      tier: 'Enterprise',
      maxMessages: UNLIMITED_MESSAGES,
      usedMessages: 500,
    });

    const result = selectBundleForConsumption([finite, unlimited], now);
    expect(result?.id).toBe('unlimited');
  });

  it('breaks ties within the same tier by most recently created', () => {
    const older = makeBundle({
      id: 'older',
      maxMessages: 10,
      usedMessages: 5,
      startDate: new Date('2026-01-01T00:00:00Z'),
    });
    const newer = makeBundle({
      id: 'newer',
      maxMessages: 10,
      usedMessages: 5,
      startDate: new Date('2026-06-01T00:00:00Z'),
    });

    const result = selectBundleForConsumption([older, newer], now);
    expect(result?.id).toBe('newer');
  });

  it('excludes bundles with no quota left, inactive bundles, and expired bundles', () => {
    const exhausted = makeBundle({
      id: 'exhausted',
      maxMessages: 10,
      usedMessages: 10,
    });
    const inactive = makeBundle({
      id: 'inactive',
      maxMessages: 10,
      usedMessages: 0,
      isActive: false,
    });
    const expired = makeBundle({
      id: 'expired',
      maxMessages: 10,
      usedMessages: 0,
      endDate: new Date('2026-01-01T00:00:00Z'),
    });
    const usable = makeBundle({
      id: 'usable',
      maxMessages: 10,
      usedMessages: 9,
    });

    const result = selectBundleForConsumption(
      [exhausted, inactive, expired, usable],
      now,
    );
    expect(result?.id).toBe('usable');
  });
});

describe('decideBillingOutcome', () => {
  it('lapses a bundle with auto-renew off, regardless of the random roll', () => {
    const bundle = makeBundle({ autoRenew: false });
    expect(decideBillingOutcome(bundle, 0)).toBe('LAPSED');
    expect(decideBillingOutcome(bundle, 0.99)).toBe('LAPSED');
  });

  it('fails payment when the roll is under the failure rate', () => {
    const bundle = makeBundle({ autoRenew: true });
    expect(decideBillingOutcome(bundle, 0)).toBe('PAYMENT_FAILED');
    expect(decideBillingOutcome(bundle, PAYMENT_FAILURE_RATE - 0.001)).toBe(
      'PAYMENT_FAILED',
    );
  });

  it('renews when the roll is at or above the failure rate', () => {
    const bundle = makeBundle({ autoRenew: true });
    expect(decideBillingOutcome(bundle, PAYMENT_FAILURE_RATE)).toBe('RENEWED');
    expect(decideBillingOutcome(bundle, 0.999)).toBe('RENEWED');
  });
});
