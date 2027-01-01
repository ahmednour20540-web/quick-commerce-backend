import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { NotificationType, UserRole } from '@prisma/client';
import { NotificationsService } from './notifications.service';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

@Controller('notifications')
@UseGuards(FirebaseAuthGuard, RolesGuard)
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  @Roles(UserRole.CUSTOMER, UserRole.MERCHANT, UserRole.CAPTAIN, UserRole.ADMIN)
  async list(
    @Req() req: any,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('unreadOnly') unreadOnly?: string,
  ) {
    return this.notificationsService.list(
      req.user.uid,
      page ? Math.max(1, parseInt(page, 10) || 1) : 1,
      limit ? Math.min(100, Math.max(1, parseInt(limit, 10) || 20)) : 20,
      unreadOnly === 'true',
    );
  }

  @Patch('read-all')
  @Roles(UserRole.CUSTOMER, UserRole.MERCHANT, UserRole.CAPTAIN, UserRole.ADMIN)
  async markAllRead(@Req() req: any) {
    return this.notificationsService.markAllRead(req.user.uid);
  }

  @Patch(':id/read')
  @Roles(UserRole.CUSTOMER, UserRole.MERCHANT, UserRole.CAPTAIN, UserRole.ADMIN)
  async markRead(@Req() req: any, @Param('id') id: string) {
    return this.notificationsService.markRead(req.user.uid, id);
  }

  @Delete(':id')
  @Roles(UserRole.CUSTOMER, UserRole.MERCHANT, UserRole.CAPTAIN, UserRole.ADMIN)
  async remove(@Req() req: any, @Param('id') id: string) {
    return this.notificationsService.remove(req.user.uid, id);
  }
}

@Controller('admin/notifications')
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminNotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  /**
   * POST /admin/notifications/send
   */
  @Post('send')
  async send(
    @Body()
    body: {
      title: string;
      body: string;
      targetAudience: 'ALL' | 'CUSTOMERS' | 'MERCHANTS' | 'CAPTAINS';
      type?: NotificationType;
    },
  ) {
    return this.notificationsService.adminSend(body);
  }

  /**
   * GET /admin/notifications/fcm-status
   * Diagnostic: counts users with/without fcmToken per role.
   */
  @Get('fcm-status')
  async fcmStatus() {
    return this.notificationsService.adminFcmStatus();
  }
}
