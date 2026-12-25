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
import { RegisterDto } from './dto/register.dto';
import { FirebaseAuthGuard } from '../../../common/guards/firebase-auth.guard';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  async register(@Body() dto: RegisterDto) {
    return this.authService.register(
      dto.firebaseIdToken,
      dto.name,
      dto.phone,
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

  @UseGuards(FirebaseAuthGuard)
  @Post('fcm-token')
  async saveFcmToken(
    @Req() req: any,
    @Body('fcmToken') fcmToken: string,
  ) {
    const firebaseUid = req.user?.uid;
    if (!firebaseUid) {
      throw new UnauthorizedException('Invalid token payload');
    }
    return this.authService.saveFcmToken(firebaseUid, fcmToken);
  }
}
