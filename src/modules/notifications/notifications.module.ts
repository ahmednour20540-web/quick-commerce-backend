import { Module } from '@nestjs/common';
import {
  NotificationsController,
  AdminNotificationsController,
} from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { FcmService } from './fcm.service';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';

@Module({
  controllers: [NotificationsController, AdminNotificationsController],
  providers: [
    NotificationsService,
    FcmService,
    FirebaseAuthGuard,
    RolesGuard,
  ],
  exports: [NotificationsService, FcmService],
})
export class NotificationsModule {}
