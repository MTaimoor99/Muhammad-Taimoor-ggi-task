import { Test } from '@nestjs/testing';
import { SubscriptionBundle } from '../domain/subscription-bundle.entity';
import { SubscriptionBundleRepository } from '../repositories/subscription-bundle.repository';
import { BillingService } from './billing.service';

function makeBundle(id: string, autoRenew: boolean): SubscriptionBundle {
  return new SubscriptionBundle(
    id,
    'Basic',
    'Monthly',
    10,
    3,
    9,
    new Date('2026-05-01T00:00:00Z'),
    new Date('2026-06-01T00:00:00Z'),
    new Date('2026-06-01T00:00:00Z'),
    autoRenew,
    true,
    null,
  );
}

describe('BillingService', () => {
  async function setup(due: SubscriptionBundle[]) {
    const findDueForRenewal = jest.fn().mockResolvedValue(due);
    const renew = jest.fn().mockResolvedValue(undefined);
    const deactivate = jest.fn().mockResolvedValue(undefined);

    const module = await Test.createTestingModule({
      providers: [
        BillingService,
        {
          provide: SubscriptionBundleRepository,
          useValue: { findDueForRenewal, renew, deactivate },
        },
      ],
    }).compile();

    return {
      service: module.get(BillingService),
      renew,
      deactivate,
    };
  }

  it('renews an auto-renewing bundle when the simulated payment succeeds', async () => {
    const bundle = makeBundle('b1', true);
    const { service, renew, deactivate } = await setup([bundle]);

    const result = await service.runBillingCycle(() => 0.99); // above failure rate

    expect(renew).toHaveBeenCalledTimes(1);
    const [id, period] = renew.mock.calls[0] as [
      string,
      { startDate: Date; endDate: Date; renewalDate: Date },
    ];
    expect(id).toBe('b1');
    expect(period.startDate).toEqual(bundle.renewalDate);
    expect(period.endDate).toBeInstanceOf(Date);
    expect(period.renewalDate).toBeInstanceOf(Date);
    expect(deactivate).not.toHaveBeenCalled();
    expect(result).toEqual({
      processed: 1,
      renewed: 1,
      paymentFailed: 0,
      lapsed: 0,
    });
  });

  it('deactivates an auto-renewing bundle when the simulated payment fails', async () => {
    const bundle = makeBundle('b2', true);
    const { service, renew, deactivate } = await setup([bundle]);

    const result = await service.runBillingCycle(() => 0); // below failure rate

    expect(deactivate).toHaveBeenCalledWith('b2');
    expect(renew).not.toHaveBeenCalled();
    expect(result).toEqual({
      processed: 1,
      renewed: 0,
      paymentFailed: 1,
      lapsed: 0,
    });
  });

  it('lets a non-renewing bundle lapse without touching the random roll outcome', async () => {
    const bundle = makeBundle('b3', false);
    const { service, renew, deactivate } = await setup([bundle]);

    const result = await service.runBillingCycle(() => 0.99);

    expect(deactivate).toHaveBeenCalledWith('b3');
    expect(renew).not.toHaveBeenCalled();
    expect(result).toEqual({
      processed: 1,
      renewed: 0,
      paymentFailed: 0,
      lapsed: 1,
    });
  });
});
