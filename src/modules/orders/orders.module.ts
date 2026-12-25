import { Module } from '@nestjs/common';
import {
  OrdersController,
  MerchantOrdersController,
  CaptainOrdersController,
  AdminOrdersController,
} from './orders.controller';
import { OrdersService } from './orders.service';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { PromoCodesModule } from '../promo-codes/promo-codes.module';
import { ZonesModule } from '../zones/zones.module';

@Module({
  imports: [PromoCodesModule, ZonesModule],
  controllers: [
    OrdersController,
    MerchantOrdersController,
    CaptainOrdersController,
    AdminOrdersController,
  ],
  providers: [OrdersService, FirebaseAuthGuard, RolesGuard],
})
export class OrdersModule {}
