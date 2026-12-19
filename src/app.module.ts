import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from './prisma/prisma.module';
import { FirebaseModule } from './firebase/firebase.module';
import { SeedsModule } from './modules/seeds/seeds.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { AuthModule } from './modules/iam/auth/auth.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    FirebaseModule,
    SeedsModule,
    CatalogModule,
    AuthModule,
  ],
})
export class AppModule {}
