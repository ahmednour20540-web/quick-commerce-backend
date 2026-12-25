import { Module } from '@nestjs/common';
import { FinanceController } from './finance.controller';
import { FinanceService } from './finance.service';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';

@Module({
  controllers: [FinanceController],
  providers: [FinanceService, FirebaseAuthGuard, RolesGuard],
  exports: [FinanceService],
})
export class FinanceModule {}
