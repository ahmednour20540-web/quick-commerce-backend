import { Module } from '@nestjs/common';
import {
  StoresController,
  MerchantStoresController,
  AdminStoresController,
} from './stores.controller';
import { StoresService } from './stores.service';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';

@Module({
  controllers: [
    StoresController,
    MerchantStoresController,
    AdminStoresController,
  ],
  providers: [StoresService, FirebaseAuthGuard, RolesGuard],
})
export class StoresModule {}
