import { Module } from '@nestjs/common';
import {
  CustomerPrescriptionsController,
  MerchantPrescriptionsController,
} from './prescriptions.controller';
import { PrescriptionsService } from './prescriptions.service';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [NotificationsModule],
  controllers: [
    CustomerPrescriptionsController,
    MerchantPrescriptionsController,
  ],
  providers: [PrescriptionsService, FirebaseAuthGuard, RolesGuard],
})
export class PrescriptionsModule {}
