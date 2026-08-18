import { Test } from '@nestjs/testing';
import { FREE_TIER_MESSAGE_LIMIT } from '../domain/user.entity';
import { UsersRepository } from '../repositories/users.repository';
import { FreeQuotaResetService } from './free-quota-reset.service';

describe('FreeQuotaResetService', () => {
  it('resets only free-tier users back to the free message limit', async () => {
    const resetFreeTierMessages = jest.fn().mockResolvedValue(2);
    const module = await Test.createTestingModule({
      providers: [
        FreeQuotaResetService,
        { provide: UsersRepository, useValue: { resetFreeTierMessages } },
      ],
    }).compile();

    const service = module.get(FreeQuotaResetService);
    await service.resetFreeTierQuota();

    expect(resetFreeTierMessages).toHaveBeenCalledWith(FREE_TIER_MESSAGE_LIMIT);
  });
});
