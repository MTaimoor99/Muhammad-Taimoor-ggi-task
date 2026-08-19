import { HttpException, HttpStatus } from '@nestjs/common';

export class QuotaExceededException extends HttpException {
  constructor() {
    super(
      {
        code: 'QUOTA_EXCEEDED',
        message:
          'You have used all your available messages for this period. Upgrade your plan or wait for your quota to reset.',
      },
      HttpStatus.PAYMENT_REQUIRED,
    );
  }
}
