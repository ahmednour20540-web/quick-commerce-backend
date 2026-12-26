import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { NotificationType, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { FcmService } from './fcm.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly fcmService: FcmService,
  ) {}

  private async getUserByUid(uid: string) {
    const user = await this.prisma.user.findUnique({
      where: { firebaseUid: uid },
    });
    if (!user) throw new ForbiddenException('User not found');
    return user;
  }

  /**
   * Helper: إنشاء Notification في DB + إرسال FCM Push لمستخدم واحد.
   */
  async notifyUser(
    userId: string,
    title: string,
    body: string,
    type: NotificationType,
    data?: Record<string, string>,
  ) {
    try {
      await this.prisma.notification.create({
        data: {
          userId,
          title,
          body,
          type,
        },
      });

      await this.fcmService.sendToUser(userId, title, body, data);
      return { sent: true };
    } catch (error: any) {
      this.logger.error(`notifyUser failed: ${error.message}`);
      return { sent: false };
    }
  }

  /**
   * Helper: إرسال إشعار لمجموعة مستخدمين (best-effort).
   */
  async notifyManyUsers(
    userIds: string[],
    title: string,
    body: string,
    type: NotificationType,
    data?: Record<string, string>,
  ) {
    if (!userIds.length) return { sent: 0 };

    try {
      await this.prisma.notification.createMany({
        data: userIds.map((userId) => ({
          userId,
          title,
          body,
          type,
        })),
      });

      const results = await Promise.allSettled(
        userIds.map((id) =>
          this.fcmService.sendToUser(id, title, body, data),
        ),
      );
      const sent = results.filter(
        (r) => r.status === 'fulfilled' && r.value?.sent,
      ).length;
      return { sent };
    } catch (error: any) {
      this.logger.error(`notifyManyUsers failed: ${error.message}`);
      return { sent: 0 };
    }
  }

  async list(
    uid: string,
    page = 1,
    limit = 20,
    unreadOnly = false,
  ) {
    const user = await this.getUserByUid(uid);
    const skip = (page - 1) * limit;

    const where: any = { userId: user.id };
    if (unreadOnly) where.isRead = false;

    const [items, total, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({
        where: { userId: user.id, isRead: false },
      }),
    ]);

    return { items, total, unreadCount, page, limit };
  }

  async markRead(uid: string, id: string) {
    const user = await this.getUserByUid(uid);

    if (!UUID_REGEX.test(id)) {
      throw new NotFoundException('Notification not found');
    }

    const notification = await this.prisma.notification.findUnique({
      where: { id },
    });
    if (!notification || notification.userId !== user.id) {
      throw new NotFoundException('Notification not found');
    }

    return this.prisma.notification.update({
      where: { id },
      data: { isRead: true },
    });
  }

  async markAllRead(uid: string) {
    const user = await this.getUserByUid(uid);

    const result = await this.prisma.notification.updateMany({
      where: { userId: user.id, isRead: false },
      data: { isRead: true },
    });

    return { message: 'All notifications marked as read', updated: result.count };
  }

  async remove(uid: string, id: string) {
    const user = await this.getUserByUid(uid);

    if (!UUID_REGEX.test(id)) {
      throw new NotFoundException('Notification not found');
    }

    const notification = await this.prisma.notification.findUnique({
      where: { id },
    });
    if (!notification || notification.userId !== user.id) {
      throw new NotFoundException('Notification not found');
    }

    await this.prisma.notification.delete({ where: { id } });
    return { message: 'Notification deleted successfully' };
  }

  async adminSend(data: {
    title: string;
    body: string;
    targetAudience: 'ALL' | 'CUSTOMERS' | 'MERCHANTS' | 'CAPTAINS';
    type?: NotificationType;
  }) {
    if (!data?.title?.trim()) {
      throw new BadRequestException('title is required');
    }
    if (!data?.body?.trim()) {
      throw new BadRequestException('body is required');
    }

    const audience = (data.targetAudience || 'ALL').toUpperCase();
    if (!['ALL', 'CUSTOMERS', 'MERCHANTS', 'CAPTAINS'].includes(audience)) {
      throw new BadRequestException('Invalid targetAudience');
    }

    let type: NotificationType = NotificationType.WARNING;
    if (data.type) {
      if (!Object.values(NotificationType).includes(data.type)) {
        throw new BadRequestException('Invalid notification type');
      }
      type = data.type;
    }

    const where: any = { isSuspended: false };
    if (audience === 'CUSTOMERS') where.role = UserRole.CUSTOMER;
    if (audience === 'MERCHANTS') where.role = UserRole.MERCHANT;
    if (audience === 'CAPTAINS') where.role = UserRole.CAPTAIN;

    const users = await this.prisma.user.findMany({
      where,
      select: { id: true, fcmToken: true },
    });

    if (!users.length) {
      return { created: 0, fcmSent: 0, targetAudience: audience };
    }

    const title = data.title.trim();
    const body = data.body.trim();

    await this.prisma.notification.createMany({
      data: users.map((u) => ({
        userId: u.id,
        title,
        body,
        type,
      })),
    });

    const fcmResults = await Promise.allSettled(
      users
        .filter((u) => !!u.fcmToken)
        .map((u) =>
          this.fcmService.sendToUser(u.id, title, body, {
            type,
            audience,
          }),
        ),
    );

    const fcmSent = fcmResults.filter(
      (r) => r.status === 'fulfilled' && r.value?.sent,
    ).length;

    return {
      message: 'Notifications sent successfully',
      created: users.length,
      fcmSent,
      targetAudience: audience,
      type,
    };
  }
}
