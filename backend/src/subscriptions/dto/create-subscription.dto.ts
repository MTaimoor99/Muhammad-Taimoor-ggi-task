import { IsBoolean, IsIn, IsOptional } from 'class-validator';
import type {
  BillingCycle,
  BundleTier,
} from '../domain/subscription-bundle.entity';

export class CreateSubscriptionDto {
  @IsIn(['Basic', 'Pro', 'Enterprise'])
  tier: BundleTier;

  @IsIn(['Monthly', 'Yearly'])
  billingCycle: BillingCycle;

  @IsOptional()
  @IsBoolean()
  autoRenew?: boolean;
}
