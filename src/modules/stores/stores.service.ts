import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { Prisma } from '@prisma/client';

@Injectable()
export class StoresService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * البحث الجغرافي عن المتاجر القريبة باستخدام PostGIS
   */
  async findNearby(lat: number, lng: number, radiusInMeters: number = 5000) {
    // بنستخدم استعلام خام (Raw Query) عشان نستفيد من إمكانيات PostGIS
    // ST_DWithin: بترجع المسافة بالظبط بين نقطتين
    // ST_Distance: بتحسب المسافة بالمتر
    // 4326: هو كود نظام الإحداثيات (WGS 84) اللي الموبايل بيستخدمه
    const stores = await this.prisma.$queryRaw`
      SELECT id, name, address, description, "isActive", rating,
             ST_Distance(location::geography, ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography) AS distance
      FROM "Store"
      WHERE "isActive" = true
        AND ST_DWithin(
          location::geography,
          ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography,
          ${radiusInMeters}
        )
      ORDER BY distance ASC;
    `;

    return stores;
  }

  /**
   * جلب تفاصيل متجر واحد مع منتجاته
   */
  async findOne(id: string) {
    const store = await this.prisma.store.findUnique({
      where: { id },
      include: {
        products: {
          where: { isActive: true },
        },
        scenarios: true,
      },
    });

    if (!store) {
      throw new NotFoundException(`Store with ID "${id}" not found`);
    }

    return store;
  }

  /**
   * إنشاء متجر جديد (هنستخدمها في تطبيق التاجر أو الإدارة)
   */
  async create(data: Prisma.StoreCreateInput) {
    return this.prisma.store.create({ data });
  }
}
