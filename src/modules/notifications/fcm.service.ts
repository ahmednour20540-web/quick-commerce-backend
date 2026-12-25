import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import * as admin from 'firebase-admin';

@Injectable()
export class FcmService {
  private readonly logger = new Logger(FcmService.name);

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
        this.logger.warn(`No FCM token for user ${userId}`);
        return { sent: false, reason: 'NO_TOKEN' };
      }

      const message: admin.messaging.Message = {
        token: user.fcmToken,
        notification: { title, body },
        data: data || {},
      };

      const response = await admin.messaging().send(message);
      return { sent: true, messageId: response };
    } catch (error: any) {
      this.logger.error(`FCM sendToUser failed: ${error.message}`);
      return { sent: false, reason: error.message };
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
      };

      const response = await admin.messaging().send(message);
      return { sent: true, messageId: response };
    } catch (error: any) {
      this.logger.error(`FCM sendToTopic failed: ${error.message}`);
      return { sent: false, reason: error.message };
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
