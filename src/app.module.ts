import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from './prisma/prisma.module';
import { FirebaseModule } from './firebase/firebase.module';
import { AuthModule } from './modules/iam/auth/auth.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }), // عشان يقرا متغيرات البيئة زي الداتابيز
    PrismaModule,
    FirebaseModule,
    AuthModule,
  ],
})
export class AppModule {}
