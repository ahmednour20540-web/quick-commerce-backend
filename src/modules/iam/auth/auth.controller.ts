import { Controller, Post, Body, Get, Req, UseGuards } from '@nestjs/common';
import { AuthService, RegisterDto } from './auth.service';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  async register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  // لاحقاً هنضيف الحماية هنا (FirebaseAuthGuard) عشان نتأكد إن المستخدم مسجل دخول
  @Get('profile')
  async getProfile(@Req() req: any) {
    // بنجيب الـ uid من التوكن اللي الموبايل بيبعته (مؤقتاً بنجيبه من الـ query للاختبار)
    const firebaseUid = req.user?.uid || req.query.uid; 
    return this.authService.getProfileByFirebaseUid(firebaseUid);
  }
}
