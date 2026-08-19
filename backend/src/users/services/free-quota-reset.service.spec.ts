import { Test } from '@nestjs/testing';
import { FREE_TIER_MESSAGE_LIMIT } from '../domain/user.entity';
import { UsersRepository } from '../repositories/users.repository';
import { FreeQuotaResetService } from './free-quota-reset.service';

describe('FreeQuotaResetService', () => {
  async function setup(resolvedCount: number) {
    const resetFreeTierMessages = jest.fn().mockResolvedValue(resolvedCount);
    const module = await Test.createTestingModule({
      providers: [
        FreeQuotaResetService,
        { provide: UsersRepository, useValue: { resetFreeTierMessages } },
      ],
    }).compile();

    return {
      service: module.get(FreeQuotaResetService),
      resetFreeTierMessages,
    };
  }

  it('resets only free-tier users back to the free message limit', async () => {
    const { service, resetFreeTierMessages } = await setup(2);

    await service.resetFreeTierQuota();

    expect(resetFreeTierMessages).toHaveBeenCalledWith(FREE_TIER_MESSAGE_LIMIT);
  });

  it('completes without error when there are no free-tier users to reset', async () => {
    const { service, resetFreeTierMessages } = await setup(0);

    await expect(service.resetFreeTierQuota()).resolves.toBeUndefined();
    expect(resetFreeTierMessages).toHaveBeenCalledTimes(1);
  });
});
