import { Module } from '@nestjs/common';
import {
  PartnerRequestsController,
  AdminPartnerRequestsController,
} from './partner-requests.controller';
import { PartnerRequestsService } from './partner-requests.service';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';

@Module({
  controllers: [
    PartnerRequestsController,
    AdminPartnerRequestsController,
  ],
  providers: [PartnerRequestsService, FirebaseAuthGuard, RolesGuard],
})
export class PartnerRequestsModule {}
