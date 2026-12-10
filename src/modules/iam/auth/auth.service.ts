import {
  Injectable,
  BadRequestException,
  UnauthorizedException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { FirebaseService } from '../../../firebase/firebase.service';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly firebaseService: FirebaseService,
  ) {}

  async register(
    firebaseIdToken: string,
    role: string,
    name?: string,
    phone?: string,
    password?: string,
  ) {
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

    // 2. التأكد إن المستخدم مش متسجل قبل كده في أي جدول
    const existingCustomer = await this.prisma.customer.findUnique({ where: { firebaseUid } });
    const existingMerchant = await this.prisma.merchant.findUnique({ where: { firebaseUid } });
    const existingCaptain = await this.prisma.captain.findUnique({ where: { firebaseUid } });
    const existingAdmin = await this.prisma.admin.findUnique({ where: { firebaseUid } });

    if (existingCustomer || existingMerchant || existingCaptain || existingAdmin) {
      throw new ConflictException('User already registered with this Firebase account');
    }

    // 3. التسجيل بناءً على الـ Role
    switch (role.toUpperCase()) {
      case 'CUSTOMER':
        return this.prisma.customer.create({
          data: {
            firebaseUid,
            phone: userPhone,
            name: name || decoded.name || 'Customer',
          },
        });

      case 'MERCHANT':
        return this.prisma.merchant.create({
          data: {
            firebaseUid,
            phone: userPhone,
            name: name || decoded.name || 'Merchant',
            password: password || 'temp_password',
            status: 'PENDING',
            storeStatus: 'CLOSED',
          },
        });

      case 'CAPTAIN':
        return this.prisma.captain.create({
          data: {
            firebaseUid,
            phone: userPhone,
            name: name || decoded.name || 'Captain',
            password: password || 'temp_password',
            status: 'PENDING',
            onlineStatus: 'OFFLINE',
          },
        });

      case 'ADMIN':
        return this.prisma.admin.create({
          data: {
            firebaseUid,
            phone: userPhone,
            name: name || decoded.name || 'Admin',
            password: password || 'temp_password',
            role: 'SUPER_ADMIN',
          },
        });

      default:
        throw new BadRequestException('Invalid role provided');
    }
  }

  async getProfile(firebaseUid: string) {
    // البحث عن المستخدم في كل الجداول
    const customer = await this.prisma.customer.findUnique({ where: { firebaseUid } });
    if (customer) return { role: 'CUSTOMER', data: customer };

    const merchant = await this.prisma.merchant.findUnique({ where: { firebaseUid } });
    if (merchant) return { role: 'MERCHANT', data: merchant };

    const captain = await this.prisma.captain.findUnique({ where: { firebaseUid } });
    if (captain) return { role: 'CAPTAIN', data: captain };

    const admin = await this.prisma.admin.findUnique({ where: { firebaseUid } });
    if (admin) return { role: 'ADMIN', data: admin };

    throw new NotFoundException('User not found');
  }
}
