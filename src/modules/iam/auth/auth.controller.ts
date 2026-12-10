import {
  Controller,
  Post,
  Body,
  Get,
  UseGuards,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { FirebaseAuthGuard } from '../../../common/guards/firebase-auth.guard';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  async register(
    @Body('firebaseIdToken') firebaseIdToken: string,
    @Body('role') role: string,
    @Body('name') name?: string,
    @Body('phone') phone?: string,
    @Body('password') password?: string,
  ) {
    return this.authService.register(
      firebaseIdToken,
      role,
      name,
      phone,
      password,
    );
  }

  @UseGuards(FirebaseAuthGuard)
  @Get('profile')
  async getProfile(@Req() req: any) {
    const firebaseUid = req.user?.uid;
    if (!firebaseUid) {
      throw new UnauthorizedException('Invalid token payload');
    }
    return this.authService.getProfile(firebaseUid);
  }
}
