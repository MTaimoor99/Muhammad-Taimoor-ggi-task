import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SubscriptionBundleRepository } from './repositories/subscription-bundle.repository';
import { SubscriptionsService } from './services/subscriptions.service';
import { SubscriptionsController } from './subscriptions.controller';

@Module({
  imports: [AuthModule],
  controllers: [SubscriptionsController],
  providers: [SubscriptionsService, SubscriptionBundleRepository],
  exports: [SubscriptionBundleRepository],
})
export class SubscriptionsModule {}
