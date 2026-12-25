import { Module } from '@nestjs/common';
import {
  DisputesController,
  AdminDisputesController,
} from './disputes.controller';
import { DisputesService } from './disputes.service';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';

@Module({
  controllers: [DisputesController, AdminDisputesController],
  providers: [DisputesService, FirebaseAuthGuard, RolesGuard],
})
export class DisputesModule {}
