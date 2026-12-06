import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from './prisma/prisma.module';
import { FirebaseModule } from './firebase/firebase.module';
import { AuthModule } from './modules/iam/auth/auth.module';
import { ScenariosModule } from './modules/scenarios/scenarios.module';
import { StoresModule } from './modules/stores/stores.module';
import { ProductsModule } from './modules/products/products.module';
import { CaptainsModule } from './modules/captains/captains.module';
import { OrdersModule } from './modules/orders/orders.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    FirebaseModule,
    AuthModule,
    ScenariosModule,
    StoresModule,
    ProductsModule,
    CaptainsModule,
    OrdersModule, // ضفنا موديول الطلبات هنا
  ],
})
export class AppModule {}
