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

  // ==========================================
  // Helpers
  // ==========================================

  private toE164(phone: string): string {
    const digits = phone.replace(/\D/g, '');
    if (digits.startsWith('20')) return `+${digits}`;
    if (digits.startsWith('0')) return `+2${digits}`;
    return `+${digits}`;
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

  // ==========================================
  // PUBLIC
  // ==========================================

  /**
   * GET /stores/nearby?lat=&lng=&radius=
   */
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

  /**
   * GET /stores/:id
   */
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

  // ==========================================
  // ADMIN
  // ==========================================

  /**
   * GET /admin/stores
   */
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

  /**
   * GET /admin/stores/:id
   */
  async findOneAdmin(id: string) {
    const merchant = await this.prisma.merchant.findUnique({
      where: { id },
      include: {
        user: true,
        masterCategory: true,
        subCategories: true,
        _count: {
          select: { storeProducts: true, orders: true },
        },
      },
    });
    if (!merchant) throw new NotFoundException('Merchant not found');

    const locationsMap = await this.getLocationsMap([id]);
    return { ...merchant, location: locationsMap[id] || null };
  }

  /**
   * POST /admin/stores
   */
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
    const existingUser = await this.prisma.user.findUnique({
      where: { phone: data.phone },
    });
    if (existingUser) throw new ConflictException('Phone already registered');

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

    let firebaseUser: any;
    try {
      firebaseUser = await this.firebaseService.auth().createUser({
        email: data.email,
        password: data.password,
        phoneNumber: this.toE164(data.phone),
        displayName: data.name,
      });
    } catch (e: any) {
      this.logger.error(`Firebase createUser failed: ${e.message}`);
      throw new BadRequestException(`Firebase: ${e.message}`);
    }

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
      try {
        await this.firebaseService.auth().deleteUser(firebaseUser.uid);
      } catch (e: any) {
        this.logger.warn(`Firebase rollback failed: ${e.message}`);
      }
      throw error;
    }
  }

  /**
   * PUT /admin/stores/:id
   */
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
      await this.prisma.$executeRaw`
        UPDATE "Merchant"
        SET location = ST_SetSRID(ST_MakePoint(${lng}::float, ${lat}::float), 4326)
        WHERE id = ${id};
      `;
    }

    return this.findOneAdmin(id);
  }

  /**
   * PATCH /admin/stores/:id/status
   */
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

  /**
   * PATCH /admin/stores/:id/open
   */
  async updateOpenStatus(id: string, isOpen: boolean) {
    await this.findOneAdmin(id);
    return this.prisma.merchant.update({
      where: { id },
      data: { isOpen },
    });
  }

  /**
   * DELETE /admin/stores/:id (Soft delete - يحول status إلى SUSPENDED)
   */
  async deleteMerchant(id: string) {
    await this.findOneAdmin(id);
    return this.prisma.merchant.update({
      where: { id },
      data: { status: 'SUSPENDED' },
    });
  }
}
