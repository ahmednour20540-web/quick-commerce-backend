import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from './prisma/prisma.module';
import { FirebaseModule } from './firebase/firebase.module';
import { SeedsModule } from './modules/seeds/seeds.module';
import { AuthModule } from './modules/iam/auth/auth.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    FirebaseModule,
    SeedsModule, // موديول الـ Seed
    AuthModule,  // موديول المصادقة الجديد
  ],
})
export class AppModule {}
