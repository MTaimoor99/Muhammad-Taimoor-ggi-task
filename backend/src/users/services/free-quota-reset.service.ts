import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { FREE_TIER_MESSAGE_LIMIT } from '../domain/user.entity';
import { UsersRepository } from '../repositories/users.repository';

@Injectable()
export class FreeQuotaResetService {
  private readonly logger = new Logger(FreeQuotaResetService.name);

  constructor(private readonly usersRepository: UsersRepository) {}

  // Midnight UTC on the 1st of every month.
  @Cron('0 0 1 * *', { name: 'reset-free-quota', timeZone: 'UTC' })
  async resetFreeTierQuota(): Promise<void> {
    const count = await this.usersRepository.resetFreeTierMessages(
      FREE_TIER_MESSAGE_LIMIT,
    );
    this.logger.log(`Reset free message quota for ${count} free-tier user(s)`);
  }
}
