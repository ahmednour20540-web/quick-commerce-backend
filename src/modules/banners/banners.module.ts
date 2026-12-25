import { Module } from '@nestjs/common';
import {
  AdminBannersController,
  PublicBannersController,
} from './banners.controller';
import { BannersService } from './banners.service';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';

@Module({
  controllers: [AdminBannersController, PublicBannersController],
  providers: [BannersService, FirebaseAuthGuard, RolesGuard],
})
export class BannersModule {}
