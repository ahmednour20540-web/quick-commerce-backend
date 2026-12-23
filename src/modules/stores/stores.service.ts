import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { FirebaseService } from '../../firebase/firebase.service';
import { Prisma, StoreType, UserRole } from '@prisma/client';

@Injectable()
export class StoresService {
  private readonly logger = new Logger(StoresService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly firebaseService: FirebaseService,
  ) {}

  // ============================================
  // Helpers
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
      'auth/invalid-phone-number': 'رقم الهاتف غير صالح (يجب أن يبدأ بـ 0 أو 20)',
      'auth/insufficient-permission': 'مشكلة في صلاحيات Firebase',
    };
    return map[code] || `فشل إنشاء حساب التاجر: ${e?.message || 'خطأ غير معروف'}`;
  }

  private validateCreateMerchant(data: any) {
    const errors: string[] = [];

    if (!data.email || typeof data.email !== 'string' || !data.email.includes('@')) {
      errors.push('email مطلوب وصالح');
    }
    if (!data.password || typeof data.password !== 'string' || data.password.length < 6) {
      errors.push('password مطلوب (6 أحرف على الأقل)');
    }
    if (!data.phone || typeof data.phone !== 'string') {
      errors.push('phone مطلوب');
    }
    if (!data.name || typeof data.name !== 'string') {
      errors.push('name مطلوب');
    }
    if (!data.storeName || typeof data.storeName !== 'string') {
      errors.push('storeName مطلوب');
    }
    if (
      !data.storeType ||
      !['grocery', 'pharmacy', 'restaurant'].includes(data.storeType)
    ) {
      errors.push('storeType يجب أن يكون: grocery | pharmacy | restaurant');
    }
    if (!data.address || typeof data.address !== 'string') {
      errors.push('address مطلوب');
    }
    if (typeof data.lat !== 'number' || data.lat < -90 || data.lat > 90) {
      errors.push('lat مطلوب (رقم بين -90 و 90)');
    }
    if (typeof data.lng !== 'number' || data.lng < -180 || data.lng > 180) {
      errors.push('lng مطلوب (رقم بين -180 و 180)');
    }

    if (errors.length > 0) {
      throw new BadRequestException(errors.join(', '));
    }
  }

  private async getLocationsMap(
    merchantIds: string[],
  ): Promise<Record<string, { lat: number; lng: number }>> {
    if (merchantIds.length === 0) return {};
    const rows = await this.prisma.$queryRaw<any[]>`
      SELECT id, ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng
      FROM "Merchant"
      WHERE id = ANY(${merchantIds}::text[])
        AND location IS NOT NULL;
    `;
    const map: Record<string, { lat: number; lng: number }> = {};
    for (const row of rows) {
      map[row.id] = { lat: row.lat, lng: row.lng };
    }
    return map;
  }

  // ============================================
  // PUBLIC
  // ============================================

  async findNearby(lat: number, lng: number, radiusInMeters: number = 15000) {
    return this.prisma.$queryRaw`
      SELECT
        m.id,
        m."storeName",
        m."storeType",
        m."logoUrl",
        m."coverImageUrl",
        m."brandColorHex",
        m.description,
        m.address,
        m.rating,
        m."isOpen",
        m."deliveryFee",
        m."minOrderAmount",
        m."estimatedPrepTimeMinutes",
        m."deliveryRadiusKm",
        m."masterCategoryId",
        ST_Y(m.location::geometry) AS lat,
        ST_X(m.location::geometry) AS lng,
        ST_Distance(
          m.location::geography,
          ST_SetSRID(ST_MakePoint(${lng}::float, ${lat}::float), 4326)::geography
        ) AS distance
      FROM "Merchant" m
      WHERE m."isOpen" = true
        AND m.status = 'APPROVED'
        AND m.location IS NOT NULL
        AND ST_DWithin(
          m.location::geography,
          ST_SetSRID(ST_MakePoint(${lng}::float, ${lat}::float), 4326)::geography,
          ${radiusInMeters}::float
        )
      ORDER BY distance ASC;
    `;
  }

  async findOnePublic(id: string) {
    const merchant = await this.prisma.merchant.findUnique({
      where: { id },
      include: {
        masterCategory: true,
        subCategories: true,
        storeProducts: {
          where: { status: 'APPROVED', isAvailable: true },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!merchant || merchant.status !== 'APPROVED') {
      throw new NotFoundException(`Store with ID "${id}" not found`);
    }

    const locationsMap = await this.getLocationsMap([id]);
    return { ...merchant, location: locationsMap[id] || null };
  }

  // ============================================
  // ADMIN
  // ============================================

  async listAll(filters?: { status?: string; storeType?: StoreType }) {
    const where: Prisma.MerchantWhereInput = {};
    if (filters?.status) where.status = filters.status;
    if (filters?.storeType) where.storeType = filters.storeType;

    const merchants = await this.prisma.merchant.findMany({
      where,
      include: {
        user: true,
        masterCategory: true,
        subCategories: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    const ids = merchants.map((m) => m.id);
    const locationsMap = await this.getLocationsMap(ids);

    return merchants.map((m) => ({
      ...m,
      location: locationsMap[m.id] || null,
    }));
  }

  async findOneAdmin(id: string) {
    const merchant = await this.prisma.merchant.findUnique({
      where: { id },
      include: {
        user: true,
        masterCategory: true,
        subCategories: true,
        _count: { select: { storeProducts: true, orders: true } },
      },
    });
    if (!merchant) throw new NotFoundException('Merchant not found');

    const locationsMap = await this.getLocationsMap([id]);
    return { ...merchant, location: locationsMap[id] || null };
  }

  async createMerchant(data: {
    email: string;
    password: string;
    phone: string;
    name: string;
    storeType: StoreType;
    storeName: string;
    address: string;
    lat: number;
    lng: number;
    logoUrl?: string;
    coverImageUrl?: string;
    brandColorHex?: string;
    description?: string;
    workingHours?: any;
    minOrderAmount?: number;
    deliveryFee?: number;
    estimatedPrepTimeMinutes?: number;
    deliveryRadiusKm?: number;
    commissionRate?: number;
    masterCategoryId?: string;
    subCategoryIds?: string[];
  }) {
    // 1. Validation (all fields)
    this.validateCreateMerchant(data);

    // 2. Check phone in DB
    const existingUser = await this.prisma.user.findUnique({
      where: { phone: data.phone },
    });
    if (existingUser) throw new ConflictException('Phone already registered');

    // 3. Validate category
    if (data.masterCategoryId) {
      const mc = await this.prisma.masterCategory.findUnique({
        where: { id: data.masterCategoryId },
      });
      if (!mc) throw new BadRequestException('Master category not found');
    }
    if (data.subCategoryIds?.length) {
      const subs = await this.prisma.subCategory.findMany({
        where: { id: { in: data.subCategoryIds } },
      });
      if (subs.length !== data.subCategoryIds.length) {
        throw new BadRequestException('Some sub categories not found');
      }
    }

    // 4. Create Firebase user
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

    // 5. Create DB records in transaction
    try {
      const merchant = await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            firebaseUid: firebaseUser.uid,
            name: data.name,
            phone: data.phone,
            role: UserRole.MERCHANT,
          },
        });

        return tx.merchant.create({
          data: {
            userId: user.id,
            storeType: data.storeType,
            storeName: data.storeName,
            address: data.address,
            logoUrl: data.logoUrl,
            coverImageUrl: data.coverImageUrl,
            brandColorHex: data.brandColorHex,
            description: data.description,
            workingHours: data.workingHours,
            minOrderAmount: data.minOrderAmount ?? 0,
            deliveryFee: data.deliveryFee ?? 0,
            estimatedPrepTimeMinutes: data.estimatedPrepTimeMinutes ?? 30,
            deliveryRadiusKm: data.deliveryRadiusKm ?? 5.0,
            commissionRate: data.commissionRate ?? 10.0,
            masterCategoryId: data.masterCategoryId,
            subCategories: data.subCategoryIds?.length
              ? { connect: data.subCategoryIds.map((sid) => ({ id: sid })) }
              : undefined,
          },
        });
      });

      await this.prisma.$executeRaw`
        UPDATE "Merchant"
        SET location = ST_SetSRID(ST_MakePoint(${data.lng}::float, ${data.lat}::float), 4326)
        WHERE id = ${merchant.id};
      `;

      return this.findOneAdmin(merchant.id);
    } catch (error: any) {
      // Rollback Firebase
      try {
        await this.firebaseService.auth().deleteUser(firebaseUser.uid);
      } catch (e: any) {
        this.logger.warn(`Firebase rollback failed: ${e.message}`);
      }

      // Translate Prisma errors
      if (error.code === 'P2002') {
        throw new ConflictException('Phone or data already exists');
      }
      if (error.code === 'P2003' || error.code === 'P2025') {
        throw new BadRequestException('Related record not found (category/subcategory)');
      }

      this.logger.error(
        `Merchant creation failed: ${error.message}`,
        error.stack,
      );
      throw new BadRequestException(`فشل إنشاء المتجر: ${error.message}`);
    }
  }

  async updateMerchant(
    id: string,
    data: {
      storeName?: string;
      storeType?: StoreType;
      address?: string;
      lat?: number;
      lng?: number;
      logoUrl?: string;
      coverImageUrl?: string;
      brandColorHex?: string;
      description?: string;
      workingHours?: any;
      minOrderAmount?: number;
      deliveryFee?: number;
      estimatedPrepTimeMinutes?: number;
      deliveryRadiusKm?: number;
      commissionRate?: number;
      masterCategoryId?: string;
      subCategoryIds?: string[];
    },
  ) {
    await this.findOneAdmin(id);

    const { lat, lng, subCategoryIds, ...rest } = data;

    if (rest.storeType && !['grocery', 'pharmacy', 'restaurant'].includes(rest.storeType)) {
      throw new BadRequestException(
        'storeType يجب أن يكون: grocery | pharmacy | restaurant',
      );
    }

    const updateData: any = { ...rest };
    if (subCategoryIds !== undefined) {
      updateData.subCategories = {
        set: subCategoryIds.map((sid) => ({ id: sid })),
      };
    }

    if (Object.keys(updateData).length > 0) {
      await this.prisma.merchant.update({
        where: { id },
        data: updateData,
      });
    }

    if (lat !== undefined && lng !== undefined) {
      if (
        typeof lat !== 'number' ||
        typeof lng !== 'number' ||
        lat < -90 ||
        lat > 90 ||
        lng < -180 ||
        lng > 180
      ) {
        throw new BadRequestException('Invalid lat/lng');
      }
      await this.prisma.$executeRaw`
        UPDATE "Merchant"
        SET location = ST_SetSRID(ST_MakePoint(${lng}::float, ${lat}::float), 4326)
        WHERE id = ${id};
      `;
    }

    return this.findOneAdmin(id);
  }

  async updateStatus(id: string, status: string) {
    const allowedStatuses = ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'];
    if (!allowedStatuses.includes(status)) {
      throw new BadRequestException(
        `Status must be one of: ${allowedStatuses.join(', ')}`,
      );
    }
    await this.findOneAdmin(id);
    return this.prisma.merchant.update({
      where: { id },
      data: { status },
    });
  }

  async updateOpenStatus(id: string, isOpen: boolean) {
    await this.findOneAdmin(id);
    return this.prisma.merchant.update({
      where: { id },
      data: { isOpen },
    });
  }

  async deleteMerchant(id: string) {
    await this.findOneAdmin(id);
    return this.prisma.merchant.update({
      where: { id },
      data: { status: 'SUSPENDED' },
    });
  }
}
