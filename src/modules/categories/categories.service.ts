import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { Prisma } from '@prisma/client';

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  // ==========================================
  // PUBLIC (للعميل - بدون حماية)
  // ==========================================

  /**
   * كل الـ Master Categories مع الـ Sub Categories.
   * GET /categories
   */
  async findAllMasterWithSubs() {
    return this.prisma.masterCategory.findMany({
      include: { subCategories: true },
      orderBy: { name: 'asc' },
    });
  }

  /**
   * Master Categories فقط.
   * GET /master-categories
   */
  async findAllMaster() {
    return this.prisma.masterCategory.findMany({
      orderBy: { name: 'asc' },
    });
  }

  /**
   * Sub Categories (مع فلتر اختياري بـ masterCategoryId).
   * GET /sub-categories?masterCategoryId=xxx
   */
  async findAllSub(masterCategoryId?: string) {
    const where = masterCategoryId ? { masterCategoryId } : {};
    return this.prisma.subCategory.findMany({
      where,
      include: { masterCategory: true },
      orderBy: { name: 'asc' },
    });
  }

  async findOneMaster(id: string) {
    const master = await this.prisma.masterCategory.findUnique({
      where: { id },
      include: { subCategories: true },
    });
    if (!master) throw new NotFoundException('Master category not found');
    return master;
  }

  async findOneSub(id: string) {
    const sub = await this.prisma.subCategory.findUnique({
      where: { id },
      include: { masterCategory: true },
    });
    if (!sub) throw new NotFoundException('Sub category not found');
    return sub;
  }

  // ==========================================
  // ADMIN - Master Categories CRUD
  // ==========================================

  async createMaster(data: Prisma.MasterCategoryCreateInput) {
    return this.prisma.masterCategory.create({ data });
  }

  async updateMaster(id: string, data: Prisma.MasterCategoryUpdateInput) {
    await this.findOneMaster(id);
    return this.prisma.masterCategory.update({ where: { id }, data });
  }

  async deleteMaster(id: string) {
    await this.findOneMaster(id);
    const subsCount = await this.prisma.subCategory.count({
      where: { masterCategoryId: id },
    });
    if (subsCount > 0) {
      throw new ConflictException(
        'Cannot delete: master category has sub-categories. Delete or move them first.',
      );
    }
    return this.prisma.masterCategory.delete({ where: { id } });
  }

  // ==========================================
  // ADMIN - Sub Categories CRUD
  // ==========================================

  async createSub(data: Prisma.SubCategoryUncheckedCreateInput) {
    // نتأكد إن الـ masterCategoryId موجود
    const master = await this.prisma.masterCategory.findUnique({
      where: { id: data.masterCategoryId },
    });
    if (!master) {
      throw new NotFoundException('Master category not found');
    }
    return this.prisma.subCategory.create({ data });
  }

  async updateSub(id: string, data: Prisma.SubCategoryUpdateInput) {
    await this.findOneSub(id);
    return this.prisma.subCategory.update({ where: { id }, data });
  }

  async deleteSub(id: string) {
    await this.findOneSub(id);
    const productsCount = await this.prisma.masterProduct.count({
      where: { subCategoryId: id },
    });
    if (productsCount > 0) {
      throw new ConflictException(
        'Cannot delete: sub-category has products. Move them first.',
      );
    }
    return this.prisma.subCategory.delete({ where: { id } });
  }
}
