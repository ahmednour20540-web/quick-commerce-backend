import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import * as admin from 'firebase-admin';

@Injectable()
export class FcmService {
  private readonly logger = new Logger(FcmService.name);

  /**
   * Android Notification Channel ID — MUST match the channel created
   * by the Customer/Merchant/Captain/Admin apps.
   */
  private static readonly ANDROID_CHANNEL_ID = 'shopora_notifications';

  constructor(private readonly prisma: PrismaService) {}

  async sendToUser(
    userId: string,
    title: string,
    body: string,
    data?: Record<string, string>,
  ) {
    try {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { fcmToken: true },
      });

      if (!user?.fcmToken) {
        this.logger.warn(`[FCM] NO_TOKEN | userId=${userId}`);
        return { sent: false, reason: 'NO_TOKEN' };
      }

      const message: admin.messaging.Message = {
        token: user.fcmToken,
        notification: { title, body },
        data: data || {},
        android: {
          priority: 'high',
          notification: {
            channelId: FcmService.ANDROID_CHANNEL_ID,
            sound: 'default',
            icon: 'ic_notification',
          },
        },
      };

      const response = await admin.messaging().send(message);
      this.logger.log(
        `[FCM] SENT | userId=${userId} | messageId=${response}`,
      );
      return { sent: true, messageId: response };
    } catch (error: any) {
      const code = error?.code || error?.errorInfo?.code || 'unknown';
      this.logger.error(
        `[FCM] FAILED | userId=${userId} | code=${code} | message=${error.message}`,
      );
      return { sent: false, reason: code, message: error.message };
    }
  }

  async sendToTopic(
    topic: string,
    title: string,
    body: string,
    data?: Record<string, string>,
  ) {
    try {
      const message: admin.messaging.Message = {
        topic,
        notification: { title, body },
        data: data || {},
        android: {
          priority: 'high',
          notification: {
            channelId: FcmService.ANDROID_CHANNEL_ID,
            sound: 'default',
            icon: 'ic_notification',
          },
        },
      };

      const response = await admin.messaging().send(message);
      this.logger.log(
        `[FCM] TOPIC_SENT | topic=${topic} | messageId=${response}`,
      );
      return { sent: true, messageId: response };
    } catch (error: any) {
      const code = error?.code || error?.errorInfo?.code || 'unknown';
      this.logger.error(
        `[FCM] TOPIC_FAILED | topic=${topic} | code=${code} | message=${error.message}`,
      );
      return { sent: false, reason: code, message: error.message };
    }
  }

  async sendToMultipleUsers(
    userIds: string[],
    title: string,
    body: string,
    data?: Record<string, string>,
  ) {
    const results = await Promise.all(
      userIds.map((id) => this.sendToUser(id, title, body, data)),
    );
    return results;
  }
}
