import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from './prisma/prisma.module';
import { FirebaseModule } from './firebase/firebase.module';
import { SeedsModule } from './modules/seeds/seeds.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { AuthModule } from './modules/iam/auth/auth.module';
import { CategoriesModule } from './modules/categories/categories.module';
import { StoresModule } from './modules/stores/stores.module';
import { StoreProductsModule } from './modules/store-products/store-products.module';
import { OrdersModule } from './modules/orders/orders.module';
import { CaptainsModule } from './modules/captains/captains.module';
import { StoriesModule } from './modules/stories/stories.module';
import { PrescriptionsModule } from './modules/prescriptions/prescriptions.module';
import { RatingsModule } from './modules/ratings/ratings.module';
import { FavoritesModule } from './modules/favorites/favorites.module';
import { AddressesModule } from './modules/addresses/addresses.module';
import { WalletModule } from './modules/wallet/wallet.module';
import { BannersModule } from './modules/banners/banners.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { DisputesModule } from './modules/disputes/disputes.module';
import { PromoCodesModule } from './modules/promo-codes/promo-codes.module';
import { ZonesModule } from './modules/zones/zones.module';
import { PartnerRequestsModule } from './modules/partner-requests/partner-requests.module';
import { FaqTermsModule } from './modules/faq-terms/faq-terms.module';
import { FinanceModule } from './modules/finance/finance.module';
import { AdminsModule } from './modules/admins/admins.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    FirebaseModule,
    SeedsModule,
    CatalogModule,
    AuthModule,
    CategoriesModule,
    StoresModule,
    StoreProductsModule,
    OrdersModule,
    CaptainsModule,
    StoriesModule,
    PrescriptionsModule,
    RatingsModule,
    FavoritesModule,
    AddressesModule,
    WalletModule,
    BannersModule,
    NotificationsModule,
    DisputesModule,
    PromoCodesModule,
    ZonesModule,
    PartnerRequestsModule,
    FaqTermsModule,
    FinanceModule,
    AdminsModule,
  ],
})
export class AppModule {}
