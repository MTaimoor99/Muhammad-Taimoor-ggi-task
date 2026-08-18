import { Test } from '@nestjs/testing';
import { PrismaService } from '../../common/prisma/prisma.service';
import { SubscriptionBundleRepository } from './subscription-bundle.repository';
import type { SubscriptionBundle as PrismaSubscriptionBundle } from '../../generated/prisma/client';

function fakeRecord(
  overrides: Partial<PrismaSubscriptionBundle> = {},
): PrismaSubscriptionBundle {
  return {
    id: 'bundle-1',
    userId: 'user-1',
    tier: 'Basic',
    billingCycle: 'Monthly',
    maxMessages: 10,
    usedMessages: 3,
    price: 9 as unknown as PrismaSubscriptionBundle['price'],
    startDate: new Date('2026-01-01T00:00:00Z'),
    endDate: new Date('2026-02-01T00:00:00Z'),
    renewalDate: new Date('2026-01-15T00:00:00Z'),
    autoRenew: true,
    isActive: true,
    cancelledAt: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  };
}

describe('SubscriptionBundleRepository', () => {
  async function setup() {
    const update = jest.fn();
    const findMany = jest.fn();

    const module = await Test.createTestingModule({
      providers: [
        SubscriptionBundleRepository,
        {
          provide: PrismaService,
          useValue: { subscriptionBundle: { update, findMany } },
        },
      ],
    }).compile();

    return {
      repository: module.get(SubscriptionBundleRepository),
      update,
      findMany,
    };
  }

  describe('deactivate', () => {
    it('marks a bundle inactive when a simulated payment fails during billing', async () => {
      const { repository, update } = await setup();
      update.mockResolvedValue(fakeRecord({ isActive: false }));

      const result = await repository.deactivate('bundle-1');

      // The write itself: exactly the isActive flag flips, nothing else.
      expect(update).toHaveBeenCalledWith({
        where: { id: 'bundle-1' },
        data: { isActive: false },
      });
      // The bundle the caller gets back reflects that it's now inactive.
      expect(result.isActive).toBe(false);
    });
  });

  describe('findDueForRenewal', () => {
    it('only surfaces active bundles whose renewalDate has passed, so billing can act on them', async () => {
      const { repository, findMany } = await setup();
      const now = new Date('2026-06-01T00:00:00Z');
      findMany.mockResolvedValue([fakeRecord({ id: 'due-bundle' })]);

      const due = await repository.findDueForRenewal(now);

      expect(findMany).toHaveBeenCalledWith({
        where: { isActive: true, renewalDate: { lte: now } },
      });
      expect(due).toHaveLength(1);
      expect(due[0].id).toBe('due-bundle');
    });
  });
});
