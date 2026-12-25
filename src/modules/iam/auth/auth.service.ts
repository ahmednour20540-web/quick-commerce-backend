import {
  Injectable,
  BadRequestException,
  UnauthorizedException,
  ConflictException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { FirebaseService } from '../../../firebase/firebase.service';
import { UserRole } from '@prisma/client';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly firebaseService: FirebaseService,
  ) {}

  /**
   * تسجيل مستخدم جديد (CUSTOMER فقط).
   * الأدمن هو من ينشئ Merchant و Captain من admin endpoints.
   */
  async register(firebaseIdToken: string, name?: string, phone?: string) {
    // 1. التحقق من توكن Firebase
    let decoded: any;
    try {
      decoded = await this.firebaseService.auth().verifyIdToken(firebaseIdToken);
    } catch (e) {
      throw new UnauthorizedException('Invalid Firebase token');
    }

    const firebaseUid = decoded.uid;
    const userPhone = phone || decoded.phone_number;

    if (!userPhone) {
      throw new BadRequestException('Phone number is required');
    }

    // 2. التأكد إن المستخدم مش متسجل
    const existingUser = await this.prisma.user.findUnique({
      where: { firebaseUid },
    });
    if (existingUser) {
      throw new ConflictException('User already registered');
    }

    // 3. إنشاء User + Customer في Transaction
    try {
      const user = await this.prisma.$transaction(async (tx) => {
        const createdUser = await tx.user.create({
          data: {
            firebaseUid,
            name: name || decoded.name || 'Customer',
            phone: userPhone,
            role: UserRole.CUSTOMER,
          },
        });

        await tx.customer.create({
          data: {
            userId: createdUser.id,
          },
        });

        return createdUser;
      });

      this.logger.log(`New customer registered: ${user.id}`);
      return this.sanitize(user);
    } catch (error: any) {
      if (error.code === 'P2002') {
        throw new ConflictException('Phone number already in use');
      }
      this.logger.error(`Register failed: ${error.message}`);
      throw error;
    }
  }

  /**
   * جلب البروفايل (مع بيانات الـ Role-specific).
   */
  async getProfile(firebaseUid: string) {
    const user = await this.prisma.user.findUnique({
      where: { firebaseUid },
      include: {
        admin: true,
        customer: true,
        merchant: true,
        captain: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return this.sanitize(user);
  }

  /**
   * حفظ FCM Token للمستخدم الحالي.
   */
  async saveFcmToken(firebaseUid: string, fcmToken: string) {
    if (!fcmToken || !String(fcmToken).trim()) {
      throw new BadRequestException('fcmToken is required');
    }

    const user = await this.prisma.user.findUnique({
      where: { firebaseUid },
      select: { id: true },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    await this.prisma.user.update({
      where: { firebaseUid },
      data: { fcmToken: String(fcmToken).trim() },
    });

    return { message: 'FCM token saved successfully' };
  }

  private sanitize(user: any) {
    if (!user) return user;
    const { ...safe } = user;
    return safe;
  }
}
