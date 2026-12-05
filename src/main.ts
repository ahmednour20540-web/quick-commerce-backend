import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { Logger } from '@nestjs/common';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  
  // بنخلي كل الـ APIs تبدأ بـ api/v1
  app.setGlobalPrefix('api/v1');
  
  // بنسمح للموبايلات إنها تكلم السيرفر
  app.enableCors();

  // Railway بيحدد البورت بتاعه لوحده، ولو مش موجود بنستخدم 3000
  const port = process.env.PORT || 3000;
  await app.listen(port, '0.0.0.0');
  
  Logger.log(`🚀 Server is running on port: ${port}`);
}
bootstrap();
