import { Module } from '@nestjs/common';
import {
  PublicStoreProductsController,
  MerchantStoreProductsController,
  AdminStoreProductsController,
} from './store-products.controller';
import { StoreProductsService } from './store-products.service';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';

@Module({
  controllers: [
    PublicStoreProductsController,
    MerchantStoreProductsController,
    AdminStoreProductsController,
  ],
  providers: [StoreProductsService, FirebaseAuthGuard, RolesGuard],
})
export class StoreProductsModule {}
