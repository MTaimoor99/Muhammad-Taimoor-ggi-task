import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { RequestUser } from '../auth/types/request-user';
import { CreateSubscriptionDto } from './dto/create-subscription.dto';
import { ToggleAutoRenewDto } from './dto/toggle-auto-renew.dto';
import { BillingService } from './services/billing.service';
import { SubscriptionsService } from './services/subscriptions.service';

@UseGuards(JwtAuthGuard)
@Controller('subscriptions')
export class SubscriptionsController {
  constructor(
    private readonly subscriptionsService: SubscriptionsService,
    private readonly billingService: BillingService,
  ) {}

  @Get('catalog')
  getCatalog() {
    return this.subscriptionsService.getCatalog();
  }

  @Get()
  list(@CurrentUser() user: RequestUser) {
    return this.subscriptionsService.list(user.id);
  }

  @Post()
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateSubscriptionDto) {
    return this.subscriptionsService.create(user.id, dto);
  }

  @Post('billing/run')
  runBilling() {
    return this.billingService.runBillingCycle();
  }

  @Patch(':id/auto-renew')
  setAutoRenew(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body() dto: ToggleAutoRenewDto,
  ) {
    return this.subscriptionsService.setAutoRenew(user.id, id, dto.autoRenew);
  }

  @Post(':id/cancel')
  cancel(@CurrentUser() user: RequestUser, @Param('id') id: string) {
    return this.subscriptionsService.cancel(user.id, id);
  }
}
