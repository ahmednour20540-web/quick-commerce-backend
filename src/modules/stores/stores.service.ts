import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { FirebaseService } from '../../firebase/firebase.service';
import { AdminRole, Prisma, StoreType, UserRole } from '@prisma/client';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PASSWORD_REGEX = /^(?=.*[A-Za-z])(?=.*\d).{6,}$/;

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
      'auth/invalid-phone-number': 'رقم الهاتف غير صالح',
      'auth/insufficient-permission': 'مشكلة في صلاحيات Firebase',
      'auth/user-not-found': 'المستخدم غير موجود في Firebase',
    };
    return map[code] || `فشل إنشاء حساب التاجر: ${e?.message || 'خطأ غير معروف'}`;
  }

  private normalizeInput(data: any) {
    const lat = data.lat ?? data.location?.lat;
    const lng = data.lng ?? data.location?.lng;
    const name = data.name || data.storeName;
    const password =
      data.password !== undefined && data.password !== null
        ? String(data.password)
        : undefined;
    const phone =
      data.phone !== undefined && data.phone !== null
        ? String(data.phone)
        : undefined;

    return {
      ...data,
      lat,
      lng,
      name,
      password,
      phone,
      storeName: data.storeName || data.name,
    };
  }

  private validateCreateMerchant(data: any) {
    const errors: string[] = [];

    if (!data.email || typeof data.email !== 'string' || !data.email.includes('@')) {
      errors.push('email مطلوب وصالح (يحتوي على @)');
    }
    if (!data.password || typeof data.password !== 'string' || data.password.length < 6) {
      errors.push('password مطلوب (6 أحرف على الأقل)');
    }
    if (!data.phone || typeof data.phone !== 'string') {
      errors.push('phone مطلوب');
    }
    if (!data.name || typeof data.name !== 'string') {
      errors.push('name مطلوب (أو storeName كـ fallback)');
    }
    if (!data.storeName || typeof data.storeName !== 'string') {
      errors.push('storeName مطلوب');
    }
    if (
      !data.storeType ||
      !['grocery', 'pharmacy', 'restaurant'].includes(data.storeType)
    ) {
      errors.push('storeType يجب أن يكون: grocery | pharmacy | restaurant (lowercase)');
    }
    if (!data.address || typeof data.address !== 'string') {
      errors.push('address مطلوب');
    }
    if (
      typeof data.lat !== 'number' ||
      isNaN(data.lat) ||
      data.lat < -90 ||
      data.lat > 90
    ) {
      errors.push('lat مطلوب (رقم بين -90 و 90) — top-level أو location.lat');
    }
    if (
      typeof data.lng !== 'number' ||
      isNaN(data.lng) ||
      data.lng < -180 ||
      data.lng > 180
    ) {
      errors.push('lng مطلوب (رقم بين -180 و 180) — top-level أو location.lng');
    }

    if (data.masterCategoryId && !UUID_REGEX.test(String(data.masterCategoryId))) {
      errors.push('masterCategoryId يجب أن يكون UUID صالح');
    }
    if (data.subCategoryIds?.length) {
      if (!Array.isArray(data.subCategoryIds)) {
        errors.push('subCategoryIds يجب أن يكون مصفوفة');
      } else {
        for (const sid of data.subCategoryIds) {
          if (typeof sid !== 'string' || !UUID_REGEX.test(sid)) {
            errors.push(`subCategoryId "${sid}" غير صالح (يجب UUID)`);
          }
        }
      }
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

  private async getMerchantByUid(uid: string) {
    const user = await this.prisma.user.findUnique({
      where: { firebaseUid: uid },
      include: { merchant: true },
    });
    if (!user?.merchant) {
      throw new NotFoundException('Merchant profile not found');
    }
    return { user, merchant: user.merchant };
  }

  // ============================================
  // PUBLIC
  // ============================================

  async findNearby(lat: number, lng: number, radiusInMeters: number = 15000) {
    return this.prisma.$queryRaw`
      SELECT
        m.id, m."storeName", m."storeType", m."logoUrl", m."coverImageUrl",
        m."brandColorHex", m.description, m.address, m.rating,
        m."isOpen", m."deliveryFee", m."minOrderAmount",
        m."estimatedPrepTimeMinutes", m."deliveryRadiusKm", m."masterCategoryId",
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
    if (!UUID_REGEX.test(id)) {
      throw new BadRequestException('Invalid store ID (must be UUID)');
    }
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
  // MERCHANT (Self)
  // ============================================

  async merchantGetMe(uid: string) {
    const { merchant } = await this.getMerchantByUid(uid);

    const full = await this.prisma.merchant.findUnique({
      where: { id: merchant.id },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            phone: true,
            email: true,
            isSuspended: true,
          },
        },
        masterCategory: true,
        subCategories: true,
        _count: { select: { storeProducts: true, orders: true } },
      },
    });

    const locationsMap = await this.getLocationsMap([merchant.id]);
    return {
      ...full,
      location: locationsMap[merchant.id] || null,
    };
  }

  async merchantUpdateLocation(
    uid: string,
    rawLat: any,
    rawLng: any,
    address?: string,
  ) {
    // 1. Validate lat/lng
    if (
      rawLat === undefined ||
      rawLat === null ||
      rawLng === undefined ||
      rawLng === null
    ) {
      throw new BadRequestException('lat و lng مطلوبين');
    }
    const lat = Number(rawLat);
    const lng = Number(rawLng);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      throw new BadRequestException('lat يجب أن يكون رقم بين -90 و 90');
    }
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
      throw new BadRequestException('lng يجب أن يكون رقم بين -180 و 180');
    }

    // 2. Validate address (optional, max 500)
    let addressTrimmed: string | undefined;
    if (address !== undefined) {
      if (typeof address !== 'string' || !address.trim()) {
        throw new BadRequestException('address يجب أن يكون نص غير فارغ');
      }
      addressTrimmed = address.trim();
      if (addressTrimmed.length > 500) {
        throw new BadRequestException('address يجب أن لا يتجاوز 500 حرف');
      }
    }

    // 3. Get merchant
    const { merchant } = await this.getMerchantByUid(uid);

    // 4. Update address if provided
    if (addressTrimmed !== undefined) {
      await this.prisma.merchant.update({
        where: { id: merchant.id },
        data: { address: addressTrimmed },
      });
    }

    // 5. Update PostGIS location
    await this.prisma.$executeRaw`
      UPDATE "Merchant"
      SET location = ST_SetSRID(ST_MakePoint(${lng}::float, ${lat}::float), 4326)
      WHERE id = ${merchant.id};
    `;

    // 6. Return updated full store
    return this.merchantGetMe(uid);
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
      include: { user: true, masterCategory: true, subCategories: true },
      orderBy: { createdAt: 'desc' },
    });

    const ids = merchants.map((m) => m.id);
    const locationsMap = await this.getLocationsMap(ids);

    return merchants.map((m) => ({
      ...m,
      phone: m.user?.phone,
      email: m.user?.email,
      location: locationsMap[m.id] || null,
    }));
  }

  async findOneAdmin(id: string) {
    if (!UUID_REGEX.test(id)) {
      throw new BadRequestException('Invalid store ID (must be UUID)');
    }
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
    return {
      ...merchant,
      phone: merchant.user?.phone,
      email: merchant.user?.email,
      location: locationsMap[id] || null,
    };
  }

  async createMerchant(rawData: any) {
    const data = this.normalizeInput(rawData);

    this.validateCreateMerchant(data);

    let existingUser: any = null;
    try {
      existingUser = await this.prisma.user.findUnique({
        where: { phone: data.phone },
      });
    } catch (e: any) {
      this.logger.error(`Phone check failed: ${e.message}`, e.stack);
      throw new BadRequestException(`فشل التحقق من رقم الهاتف: ${e.message}`);
    }
    if (existingUser) throw new ConflictException('Phone already registered');

    if (data.masterCategoryId) {
      try {
        const mc = await this.prisma.masterCategory.findUnique({
          where: { id: data.masterCategoryId },
        });
        if (!mc) throw new BadRequestException('Master category not found');
      } catch (e: any) {
        if (e instanceof BadRequestException) throw e;
        this.logger.error(`Master category lookup failed: ${e.message}`, e.stack);
        throw new BadRequestException(`Master category غير صالح: ${e.message}`);
      }
    }
    if (data.subCategoryIds?.length) {
      try {
        const subs = await this.prisma.subCategory.findMany({
          where: { id: { in: data.subCategoryIds } },
        });
        if (subs.length !== data.subCategoryIds.length) {
          throw new BadRequestException('Some sub categories not found');
        }
      } catch (e: any) {
        if (e instanceof BadRequestException) throw e;
        this.logger.error(`Sub category lookup failed: ${e.message}`, e.stack);
        throw new BadRequestException(`Sub category غير صالح: ${e.message}`);
      }
    }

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
      this.logger.error(
        `Firebase createUser failed: ${code} - ${e.message}`,
        e.stack,
      );
      throw new BadRequestException(this.translateFirebaseError(e));
    }

    try {
      const merchant = await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            firebaseUid: firebaseUser.uid,
            name: data.name,
            phone: data.phone,
            email: data.email,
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
              ? {
                  connect: data.subCategoryIds.map((sid: string) => ({
                    id: sid,
                  })),
                }
              : undefined,
          },
        });
      });

      try {
        await this.prisma.$executeRaw`
          UPDATE "Merchant"
          SET location = ST_SetSRID(ST_MakePoint(${data.lng}::float, ${data.lat}::float), 4326)
          WHERE id = ${merchant.id};
        `;
      } catch (e: any) {
        this.logger.error(`PostGIS update failed: ${e.message}`, e.stack);
        throw new BadRequestException(
          `فشل حفظ الموقع الجغرافي: ${e.message}`,
        );
      }

      return this.findOneAdmin(merchant.id);
    } catch (error: any) {
      try {
        await this.firebaseService.auth().deleteUser(firebaseUser.uid);
      } catch (e: any) {
        this.logger.warn(`Firebase rollback failed: ${e.message}`);
      }

      if (error instanceof BadRequestException) throw error;
      if (error instanceof ConflictException) throw error;

      this.logger.error(`Merchant creation failed: ${error.message}`, error.stack);

      if (error.code === 'P2002') {
        throw new ConflictException('Phone or data already exists');
      }
      if (error.code === 'P2003' || error.code === 'P2025') {
        throw new BadRequestException(
          'Related record not found (category/subcategory)',
        );
      }

      throw new BadRequestException(`فشل إنشاء المتجر: ${error.message}`);
    }
  }

  async updateMerchant(id: string, data: any) {
    await this.findOneAdmin(id);

    const { lat, lng, subCategoryIds, ...rest } = data;

    if (
      rest.storeType &&
      !['grocery', 'pharmacy', 'restaurant'].includes(rest.storeType)
    ) {
      throw new BadRequestException(
        'storeType يجب أن يكون: grocery | pharmacy | restaurant',
      );
    }

    const updateData: any = { ...rest };
    if (subCategoryIds !== undefined) {
      if (!Array.isArray(subCategoryIds)) {
        throw new BadRequestException('subCategoryIds يجب أن يكون مصفوفة');
      }
      for (const sid of subCategoryIds) {
        if (typeof sid !== 'string' || !UUID_REGEX.test(sid)) {
          throw new BadRequestException(`subCategoryId "${sid}" غير صالح`);
        }
      }
      updateData.subCategories = {
        set: subCategoryIds.map((sid: string) => ({ id: sid })),
      };
    }

    if (Object.keys(updateData).length > 0) {
      try {
        await this.prisma.merchant.update({
          where: { id },
          data: updateData,
        });
      } catch (e: any) {
        if (e.code === 'P2002') {
          throw new ConflictException('Data already exists');
        }
        this.logger.error(`Merchant update failed: ${e.message}`, e.stack);
        throw new BadRequestException(`فشل تحديث المتجر: ${e.message}`);
      }
    }

    if (lat !== undefined && lng !== undefined) {
      if (
        typeof lat !== 'number' ||
        typeof lng !== 'number' ||
        isNaN(lat) ||
        isNaN(lng) ||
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

  /**
   * Hard Delete — SUPER_ADMIN only
   * Deletes merchant + all related records in one atomic transaction.
   * Refuses if merchant has any Orders (financial/legal records).
   * Deletes Firebase user (best-effort) + writes Audit Log.
   */
  async permanentDeleteMerchant(adminUid: string, id: string) {
    // 1. Admin must be SUPER_ADMIN (defense-in-depth)
    const adminUser = await this.prisma.user.findUnique({
      where: { firebaseUid: adminUid },
      include: { admin: true },
    });
    if (
      !adminUser?.admin ||
      adminUser.admin.adminRole !== AdminRole.SUPER_ADMIN
    ) {
      throw new ForbiddenException('ليس لديك صلاحية (SUPER_ADMIN فقط)');
    }
    const adminId = adminUser.admin.id;

    // 2. Validate UUID
    if (!UUID_REGEX.test(id)) {
      throw new NotFoundException('المتجر غير موجود');
    }

    // 3. Fetch merchant with user
    const merchant = await this.prisma.merchant.findUnique({
      where: { id },
      include: { user: true },
    });
    if (!merchant) {
      throw new NotFoundException('المتجر غير موجود');
    }

    // 4. Refuse if merchant has orders (protect financial/legal records)
    const ordersCount = await this.prisma.order.count({
      where: { merchantId: id },
    });
    if (ordersCount > 0) {
      throw new ConflictException({
        statusCode: 409,
        code: 'MERCHANT_HAS_ORDERS',
        message:
          'لا يمكن حذف متجر له طلبات. استخدم Soft Delete (SUSPENDED) بدلاً من ذلك.',
      });
    }

    // 5. Atomic delete (FK-safe order)
    const result = await this.prisma.$transaction(async (tx) => {
      // 5a. StoryViews (FK → Story)
      const stories = await tx.story.findMany({
        where: { merchantId: id },
        select: { id: true },
      });
      const storyIds = stories.map((s) => s.id);

      const storyViewsDel = storyIds.length
        ? await tx.storyView.deleteMany({
            where: { storyId: { in: storyIds } },
          })
        : { count: 0 };

      // 5b. Stories (FK → Merchant)
      const storiesDel = await tx.story.deleteMany({
        where: { merchantId: id },
      });

      // 5c. Favorites (FK → Merchant)
      const favoritesDel = await tx.favorite.deleteMany({
        where: { merchantId: id },
      });

      // 5d. Ratings (FK → Merchant)
      const ratingsDel = await tx.rating.deleteMany({
        where: { merchantId: id },
      });

      // 5e. PrescriptionItems (FK → Prescription) + Prescriptions (FK → Merchant)
      const prescriptions = await tx.prescription.findMany({
        where: { pharmacyId: id },
        select: { id: true },
      });
      const prescriptionIds = prescriptions.map((p) => p.id);

      const prescriptionItemsDel = prescriptionIds.length
        ? await tx.prescriptionItem.deleteMany({
            where: { prescriptionId: { in: prescriptionIds } },
          })
        : { count: 0 };

      const prescriptionsDel = await tx.prescription.deleteMany({
        where: { pharmacyId: id },
      });

      // 5f. StoreProducts (FK → Merchant)
      const storeProductsDel = await tx.storeProduct.deleteMany({
        where: { merchantId: id },
      });

      // 5g. CategoryCommissions (FK → Merchant)
      const categoryCommissionsDel = await tx.categoryCommission.deleteMany({
        where: { merchantId: id },
      });

      // 5h. Payouts (FK → Merchant)
      const payoutsDel = await tx.payout.deleteMany({
        where: { merchantId: id },
      });

      // 5i. Merchant itself
      await tx.merchant.delete({ where: { id } });

      // 5j. User's notifications + User record
      await tx.notification.deleteMany({
        where: { userId: merchant.userId },
      });
      await tx.user.delete({ where: { id: merchant.userId } });

      // 5k. Audit Log (mandatory)
      await tx.auditLog.create({
        data: {
          adminId,
          action: 'MERCHANT_PERMANENT_DELETE',
          entityType: 'Merchant',
          entityId: id,
          details: {
            storeName: merchant.storeName,
            ownerEmail: merchant.user.email,
            ownerPhone: merchant.user.phone,
            deletedCounts: {
              storeProducts: storeProductsDel.count,
              stories: storiesDel.count,
              storyViews: storyViewsDel.count,
              favorites: favoritesDel.count,
              ratings: ratingsDel.count,
              prescriptions: prescriptionsDel.count,
              prescriptionItems: prescriptionItemsDel.count,
              categoryCommissions: categoryCommissionsDel.count,
              payouts: payoutsDel.count,
            },
          },
        },
      });

      return {
        deletedMerchantId: id,
        firebaseUid: merchant.user.firebaseUid,
        deletedCounts: {
          storeProducts: storeProductsDel.count,
          stories: storiesDel.count,
          storyViews: storyViewsDel.count,
          favorites: favoritesDel.count,
          ratings: ratingsDel.count,
          prescriptions: prescriptionsDel.count,
          categoryCommissions: categoryCommissionsDel.count,
          payouts: payoutsDel.count,
        },
      };
    });

    // 6. Delete Firebase user (best-effort, outside transaction)
    try {
      if (result.firebaseUid) {
        await this.firebaseService.auth().deleteUser(result.firebaseUid);
      }
    } catch (e: any) {
      this.logger.warn(
        `Firebase deleteUser failed for ${result.firebaseUid}: ${e.message}`,
      );
    }

    return {
      message: 'تم حذف المتجر نهائياً',
      deletedMerchantId: result.deletedMerchantId,
      deletedCounts: result.deletedCounts,
    };
  }

  // ============================================
  // PASSWORD RESET (Admin)
  // ============================================

  async updateMerchantPassword(id: string, newPassword: string) {
    if (!newPassword || typeof newPassword !== 'string') {
      throw new BadRequestException('newPassword is required');
    }
    if (!PASSWORD_REGEX.test(newPassword)) {
      throw new BadRequestException(
        'كلمة السر يجب أن تكون 6 أحرف على الأقل وتحتوي على حرف ورقم',
      );
    }

    if (!UUID_REGEX.test(id)) {
      throw new BadRequestException('Invalid store ID (must be UUID)');
    }
    const merchant = await this.prisma.merchant.findUnique({
      where: { id },
      include: { user: true },
    });
    if (!merchant) throw new NotFoundException('Merchant not found');
    if (!merchant.user?.firebaseUid) {
      throw new BadRequestException('User has no Firebase UID');
    }

    try {
      await this.firebaseService.auth().updateUser(merchant.user.firebaseUid, {
        password: newPassword,
      });
    } catch (e: any) {
      const code = e?.code || e?.errorInfo?.code || 'unknown';
      this.logger.error(
        `Firebase updateUser password failed for merchant ${id}: ${code} - ${e.message}`,
        e.stack,
      );
      throw new BadRequestException(this.translateFirebaseError(e));
    }

    try {
      await this.firebaseService
        .auth()
        .revokeRefreshTokens(merchant.user.firebaseUid);
    } catch (e: any) {
      this.logger.warn(
        `Revoke refresh tokens failed for merchant ${id}: ${e.message}`,
      );
    }

    return {
      message: 'تم تحديث كلمة المرور بنجاح',
    };
  }
}
