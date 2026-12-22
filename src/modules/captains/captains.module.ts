import { Module } from '@nestjs/common';
import {
  CaptainsController,
  CustomerCaptainsController,
  AdminCaptainsController,
} from './captains.controller';
import { CaptainsService } from './captains.service';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';

@Module({
  controllers: [
    CaptainsController,          // ← أول (للـ Captain-specific routes)
    CustomerCaptainsController,  // ← تاني (للـ :id public route)
    AdminCaptainsController,
  ],
  providers: [CaptainsService, FirebaseAuthGuard, RolesGuard],
})
export class CaptainsModule {}
