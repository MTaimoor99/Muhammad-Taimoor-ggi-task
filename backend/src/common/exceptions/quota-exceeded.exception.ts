import { HttpException, HttpStatus } from '@nestjs/common';

export class QuotaExceededException extends HttpException {
  constructor() {
    super(
      {
        code: 'QUOTA_EXCEEDED',
        message:
          'You have used all your free messages for this month. A subscription is required to continue.',
      },
      HttpStatus.PAYMENT_REQUIRED,
    );
  }
}
