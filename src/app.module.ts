import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from './prisma/prisma.module';
import { FirebaseModule } from './firebase/firebase.module';
import { AuthModule } from './modules/iam/auth/auth.module';
import { ScenariosModule } from './modules/scenarios/scenarios.module';
import { StoresModule } from './modules/stores/stores.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    FirebaseModule,
    AuthModule,
    ScenariosModule,
    StoresModule, // ضفنا موديول المتاجر هنا
  ],
})
export class AppModule {}
