import { Module } from '@nestjs/common';
import { UsersRepository } from './repositories/users.repository';
import { FreeQuotaResetService } from './services/free-quota-reset.service';

@Module({
  providers: [UsersRepository, FreeQuotaResetService],
  exports: [UsersRepository],
})
export class UsersModule {}
