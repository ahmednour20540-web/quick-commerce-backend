import { ConflictException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class SeedsService {
  constructor(private readonly prisma: PrismaService) {}

  async seedCategories() {
    const grocery = await this.prisma.masterCategory.upsert({
      where: { id: '11111111-1111-1111-1111-111111111111' },
      update: {},
      create: {
        id: '11111111-1111-1111-1111-111111111111',
        name: 'بقالة',
        imageUrl: 'https://example.com/grocery.png',
      },
    });

    const pharmacy = await this.prisma.masterCategory.upsert({
      where: { id: '22222222-2222-2222-2222-222222222222' },
      update: {},
      create: {
        id: '22222222-2222-2222-2222-222222222222',
        name: 'صيدلية',
        imageUrl: 'https://example.com/pharmacy.png',
      },
    });

    const restaurants = await this.prisma.masterCategory.upsert({
      where: { id: '33333333-3333-3333-3333-333333333333' },
      update: {},
      create: {
        id: '33333333-3333-3333-3333-333333333333',
        name: 'مطاعم',
        imageUrl: 'https://example.com/restaurants.png',
      },
    });

    await this.prisma.subCategory.createMany({
      data: [
        { masterCategoryId: grocery.id, name: 'خضار وفواكه', imageUrl: 'https://example.com/veg.png' },
        { masterCategoryId: grocery.id, name: 'لحوم ودواجن', imageUrl: 'https://example.com/meat.png' },
        { masterCategoryId: grocery.id, name: 'ألبان وأجبان', imageUrl: 'https://example.com/dairy.png' },
        { masterCategoryId: pharmacy.id, name: 'أدوية', imageUrl: 'https://example.com/meds.png' },
        { masterCategoryId: pharmacy.id, name: 'عناية شخصية', imageUrl: 'https://example.com/care.png' },
        { masterCategoryId: restaurants.id, name: 'وجبات سريعة', imageUrl: 'https://example.com/fastfood.png' },
        { masterCategoryId: restaurants.id, name: 'حلويات', imageUrl: 'https://example.com/sweets.png' },
      ],
      skipDuplicates: true,
    });

    return {
      message: 'تم إضافة الفئات الرئيسية والفرعية بنجاح!',
      masterCategoriesCount: 3,
      subCategoriesCount: 7,
    };
  }

  /**
   * إنشاء حساب Admin حقيقي في الداتابيز.
   * بيتحول من Firebase UID (اللي اتعمل في Console).
   */
  async seedAdmin(firebaseUid: string, phone: string, name: string) {
    if (!firebaseUid || !phone || !name) {
      throw new ConflictException('firebaseUid, phone, and name are required');
    }

    const existing = await this.prisma.user.findUnique({
      where: { firebaseUid },
    });

    if (existing) {
      if (existing.role === 'ADMIN') {
        return { message: 'Admin already exists', user: existing };
      }
      throw new ConflictException('User exists with a different role');
    }

    const user = await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: {
          firebaseUid,
          name,
          phone,
          role: 'ADMIN',
        },
      });

      await tx.admin.create({
        data: {
          userId: u.id,
          adminRole: 'SUPER_ADMIN',
        },
      });

      return u;
    });

    return { message: 'Admin seeded successfully', user };
  }
}
