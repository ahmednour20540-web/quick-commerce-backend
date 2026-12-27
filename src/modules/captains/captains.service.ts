import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { FirebaseService } from '../../firebase/firebase.service';
import { Prisma, UserRole } from '@prisma/client';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PASSWORD_REGEX = /^(?=.*[A-Za-z])(?=.*\d).{6,}$/;

@Injectable()
export class CaptainsService {
  private readonly logger = new Logger(CaptainsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly firebaseService: FirebaseService,
  ) {}

  // ============================================
  // HELPERS
  // ============================================

  private toE164(phone: string): string {
    const digits = phone.replace(/\D/g, '');
    if (digits.startsWith('20') && digits.length >= 12) return `+${digits}`;
    if (digits.startsWith('0')) return `+20${digits.slice(1)}`;
    if (digits.startsWith('1') && digits.length === 10) return `+20${digits}`;
    return `+20${digits}`;
  }

  private translateFirebaseError(e: any): string {
    const code = e?.code || e?.errorInfo?.code || '';
    const map: Record<string, string> = {
      'auth/email-already-exists': 'هذا الإيميل مسجل بالفعل في Firebase',
      'auth/invalid-email': 'الإيميل غير صالح',
      'auth/weak-password': 'كلمة السر قصيرة (6 أحرف على الأقل)',
      'auth/invalid-password': 'كلمة السر غير صالحة (6 أحرف على الأقل)',
      'auth/phone-number-already-exists': 'رقم الهاتف مسجل بالفعل في Firebase',
      'auth/invalid-phone-number': 'رقم الهاتف غير صالح',
      'auth/insufficient-permission': 'مشكلة في صلاحيات Firebase',
      'auth/user-not-found': 'المستخدم غير موجود في Firebase',
    };
    return map[code] || `فشل إنشاء حساب الكابتن: ${e?.message || 'خطأ غير معروف'}`;
  }

  private async getCaptainByUid(uid: string) {
    const user = await this.prisma.user.findUnique({
      where: { firebaseUid: uid },
      include: { captain: true },
    });
    if (!user?.captain) throw new ForbiddenException('Captain not found');
    return { user, captain: user.captain };
  }

  private async checkNotSuspended(uid: string) {
    const user = await this.prisma.user.findUnique({
      where: { firebaseUid: uid },
    });
    if (!user) throw new ForbiddenException('User not found');
    if (user.isSuspended) {
      throw new ForbiddenException('Your account has been suspended');
    }
    return user;
  }

  private async getCustomerByUid(uid: string) {
    const user = await this.prisma.user.findUnique({
      where: { firebaseUid: uid },
      include: { customer: true },
    });
    if (!user?.customer) throw new ForbiddenException('Customer not found');
    return user.customer;
  }

  // ============================================
  // CAPTAIN - PROFILE (Self)
  // ============================================

  async captainGetMe(uid: string) {
    const { user, captain } = await this.getCaptainByUid(uid);
    return {
      id: captain.id,
      userId: user.id,
      firebaseUid: user.firebaseUid,
      name: user.name,
      phone: user.phone,
      email: user.email,
      role: user.role,
      isSuspended: user.isSuspended,
      vehicleType: captain.vehicleType,
      onlineStatus: captain.onlineStatus,
      status: captain.status,
      rating: captain.rating,
      profileImageUrl: captain.profileImageUrl,
      currentCashInHand: captain.currentCashInHand,
      totalEarnings: captain.totalEarnings,
    };
  }

  // ============================================
  // CAPTAIN - STATUS
  // ============================================

  async captainUpdateStatus(uid: string, status: string) {
    const allowed = ['ONLINE', 'OFFLINE', 'BUSY'];
    if (!allowed.includes(status)) {
      throw new BadRequestException(
        `Status must be one of: ${allowed.join(', ')}`,
      );
    }

    await this.checkNotSuspended(uid);
    const { captain } = await this.getCaptainByUid(uid);

    return this.prisma.captain.update({
      where: { id: captain.id },
      data: { onlineStatus: status },
    });
  }

  // ============================================
  // CAPTAIN - LOCATION
  // ============================================

  async captainUpdateLocation(uid: string, lat: number, lng: number) {
    if (lat === undefined || lng === undefined || isNaN(lat) || isNaN(lng)) {
      throw new BadRequestException('lat and lng are required');
    }
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      throw new BadRequestException('Invalid coordinates');
    }

    await this.checkNotSuspended(uid);
    const { captain } = await this.getCaptainByUid(uid);

    if (captain.onlineStatus !== 'ONLINE') {
      throw new ForbiddenException(
        'Captain must be ONLINE to update location',
      );
    }

    await this.prisma.captain.update({
      where: { id: captain.id },
      data: { currentLat: lat, currentLng: lng },
    });

    return { message: 'Location updated', lat, lng };
  }

  // ============================================
  // CAPTAIN - WALLET (Read-Only)
  // ============================================

  async captainGetWallet(uid: string) {
    const { captain } = await this.getCaptainByUid(uid);
    return {
      cashInHand: captain.currentCashInHand,
      totalEarnings: captain.totalEarnings,
      onlineStatus: captain.onlineStatus,
      rating: captain.rating,
    };
  }

  async captainEarningsHistory(uid: string) {
    const { captain } = await this.getCaptainByUid(uid);
    const now = new Date();

    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
    );
    const startOfYesterday = new Date(startOfToday);
    startOfYesterday.setDate(startOfYesterday.getDate() - 1);
    const startOfWeek = new Date(startOfToday);
    startOfWeek.setDate(startOfWeek.getDate() - 7);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const orders = await this.prisma.order.findMany({
      where: {
        captainId: captain.id,
        status: 'DELIVERED',
        deliveredAt: { not: null },
      },
      select: { deliveryFee: true, deliveredAt: true },
    });

    const sum = (from: Date, to?: Date) =>
      orders
        .filter((o) => {
          if (!o.deliveredAt) return false;
          if (o.deliveredAt < from) return false;
          if (to && o.deliveredAt >= to) return false;
          return true;
        })
        .reduce((acc, o) => acc + Number(o.deliveryFee), 0);

    return {
      today: sum(startOfToday),
      yesterday: sum(startOfYesterday, startOfToday),
      week: sum(startOfWeek),
      month: sum(startOfMonth),
      allTime: sum(new Date(0)),
    };
  }

  async captainOrderHistory(
    uid: string,
    page: number = 1,
    limit: number = 20,
  ) {
    const { captain } = await this.getCaptainByUid(uid);
    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      this.prisma.order.findMany({
        where: { captainId: captain.id, status: 'DELIVERED' },
        include: {
          merchant: { select: { id: true, storeName: true, logoUrl: true } },
          items: { include: { product: true } },
        },
        orderBy: { deliveredAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.order.count({
        where: { captainId: captain.id, status: 'DELIVERED' },
      }),
    ]);

    return { items, total, page, limit };
  }

  // ============================================
  // CUSTOMER - FAVORITE CAPTAINS
  // ============================================

  async customerAddFavorite(uid: string, captainId: string) {
    const customer = await this.getCustomerByUid(uid);
    if (!UUID_REGEX.test(captainId)) {
      throw new BadRequestException('Invalid captainId (must be UUID)');
    }
    const captain = await this.prisma.captain.findUnique({
      where: { id: captainId },
    });
    if (!captain) throw new NotFoundException('Captain not found');

    try {
      return await this.prisma.favoriteCaptain.create({
        data: { customerId: customer.id, captainId },
      });
    } catch (e: any) {
      if (e.code === 'P2002') {
        throw new ConflictException('Captain already in favorites');
      }
      throw e;
    }
  }

  async customerRemoveFavorite(uid: string, captainId: string) {
    const customer = await this.getCustomerByUid(uid);
    if (!UUID_REGEX.test(captainId)) {
      throw new BadRequestException('Invalid captainId (must be UUID)');
    }
    const existing = await this.prisma.favoriteCaptain.findUnique({
      where: {
        customerId_captainId: { customerId: customer.id, captainId },
      },
    });
    if (!existing) throw new NotFoundException('Favorite not found');
    return this.prisma.favoriteCaptain.delete({ where: { id: existing.id } });
  }

  async customerListFavorites(uid: string) {
    const customer = await this.getCustomerByUid(uid);
    const favorites = await this.prisma.favoriteCaptain.findMany({
      where: { customerId: customer.id },
      include: {
        captain: {
          select: {
            id: true,
            vehicleType: true,
            rating: true,
            profileImageUrl: true,
            user: { select: { name: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return favorites.map((f) => ({
      id: f.id,
      captainId: f.captainId,
      name: f.captain.user.name,
      vehicleType: f.captain.vehicleType,
      rating: f.captain.rating,
      profileImageUrl: f.captain.profileImageUrl,
      addedAt: f.createdAt,
    }));
  }

  // ============================================
  // PUBLIC - PROFILE (Limited Data)
  // ============================================

  async publicGetCaptain(id: string) {
    if (!UUID_REGEX.test(id)) {
      throw new BadRequestException('Invalid captain ID (must be UUID)');
    }
    const captain = await this.prisma.captain.findUnique({
      where: { id },
      select: {
        id: true,
        vehicleType: true,
        rating: true,
        profileImageUrl: true,
        user: { select: { name: true } },
      },
    });
    if (!captain) throw new NotFoundException('Captain not found');
    return {
      id: captain.id,
      name: captain.user.name,
      vehicleType: captain.vehicleType,
      rating: captain.rating,
      profileImageUrl: captain.profileImageUrl,
    };
  }

  // ============================================
  // ADMIN
  // ============================================

  async adminList(filters?: { status?: string; search?: string }) {
    const where: Prisma.CaptainWhereInput = {};
    if (filters?.status) where.status = filters.status;
    if (filters?.search) {
      where.OR = [
        { user: { name: { contains: filters.search, mode: 'insensitive' } } },
        { user: { phone: { contains: filters.search, mode: 'insensitive' } } },
      ];
    }

    return this.prisma.captain.findMany({
      where,
      include: { user: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async adminGetOne(id: string) {
    if (!UUID_REGEX.test(id)) {
      throw new BadRequestException('Invalid captain ID (must be UUID)');
    }
    const captain = await this.prisma.captain.findUnique({
      where: { id },
      include: {
        user: true,
        _count: { select: { orders: true, settlements: true } },
      },
    });
    if (!captain) throw new NotFoundException('Captain not found');
    return captain;
  }

  async adminCreateCaptain(data: {
    email: string;
    password: string;
    phone: string;
    name: string;
    vehicleType?: string;
    profileImageUrl?: string;
  }) {
    const existingUser = await this.prisma.user.findUnique({
      where: { phone: data.phone },
    });
    if (existingUser) throw new ConflictException('Phone already registered');

    let firebaseUser: any;
    try {
      firebaseUser = await this.firebaseService.auth().createUser({
        email: data.email,
        password: data.password,
        phoneNumber: this.toE164(data.phone),
        displayName: data.name,
      });
    } catch (e: any) {
      const code = e?.code || e?.errorInfo?.code || 'unknown';
      this.logger.error(`Firebase createUser failed: ${code} - ${e.message}`);
      throw new BadRequestException(this.translateFirebaseError(e));
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            firebaseUid: firebaseUser.uid,
            name: data.name,
            phone: data.phone,
            email: data.email,
            role: UserRole.CAPTAIN,
          },
        });

        return tx.captain.create({
          data: {
            userId: user.id,
            vehicleType: data.vehicleType,
            profileImageUrl: data.profileImageUrl,
            status: 'ACTIVE',
            onlineStatus: 'OFFLINE',
          },
          include: { user: true },
        });
      });
    } catch (error: any) {
      try {
        await this.firebaseService.auth().deleteUser(firebaseUser.uid);
      } catch (e: any) {
        this.logger.warn(`Firebase rollback failed: ${e.message}`);
      }
      if (error.code === 'P2002') {
        throw new ConflictException('Phone already registered');
      }
      throw new BadRequestException(`فشل إنشاء الكابتن: ${error.message}`);
    }
  }

  async adminUpdateStatus(id: string, status: string) {
    const allowed = ['ACTIVE', 'SUSPENDED', 'PENDING'];
    if (!allowed.includes(status)) {
      throw new BadRequestException(
        `Status must be one of: ${allowed.join(', ')}`,
      );
    }

    const captain = await this.prisma.captain.findUnique({
      where: { id },
      include: { user: true },
    });
    if (!captain) throw new NotFoundException('Captain not found');

    const isSuspended = status === 'SUSPENDED';

    await this.prisma.$transaction(async (tx) => {
      await tx.captain.update({ where: { id }, data: { status } });
      await tx.user.update({
        where: { id: captain.userId },
        data: { isSuspended },
      });
    });

    return this.adminGetOne(id);
  }

  // ============================================
  // PASSWORD RESET (Admin)
  // ============================================

  async updateCaptainPassword(id: string, newPassword: string) {
    if (!newPassword || typeof newPassword !== 'string') {
      throw new BadRequestException('newPassword is required');
    }
    if (!PASSWORD_REGEX.test(newPassword)) {
      throw new BadRequestException(
        'كلمة السر يجب أن تكون 6 أحرف على الأقل وتحتوي على حرف ورقم',
      );
    }

    if (!UUID_REGEX.test(id)) {
      throw new BadRequestException('Invalid captain ID (must be UUID)');
    }
    const captain = await this.prisma.captain.findUnique({
      where: { id },
      include: { user: true },
    });
    if (!captain) throw new NotFoundException('Captain not found');
    if (!captain.user?.firebaseUid) {
      throw new BadRequestException('User has no Firebase UID');
    }

    try {
      await this.firebaseService.auth().updateUser(captain.user.firebaseUid, {
        password: newPassword,
      });
    } catch (e: any) {
      const code = e?.code || e?.errorInfo?.code || 'unknown';
      this.logger.error(
        `Firebase updateUser password failed for captain ${id}: ${code} - ${e.message}`,
        e.stack,
      );
      throw new BadRequestException(this.translateFirebaseError(e));
    }

    try {
      await this.firebaseService
        .auth()
        .revokeRefreshTokens(captain.user.firebaseUid);
    } catch (e: any) {
      this.logger.warn(
        `Revoke refresh tokens failed for captain ${id}: ${e.message}`,
      );
    }

    return {
      message: 'تم تحديث كلمة المرور بنجاح',
    };
  }
}
