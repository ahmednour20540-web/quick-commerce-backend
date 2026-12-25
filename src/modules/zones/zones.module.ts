import { Module } from '@nestjs/common';
import { ZonesController, AdminZonesController } from './zones.controller';
import { ZonesService } from './zones.service';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';

@Module({
  controllers: [ZonesController, AdminZonesController],
  providers: [ZonesService, FirebaseAuthGuard, RolesGuard],
  exports: [ZonesService],
})
export class ZonesModule {}
