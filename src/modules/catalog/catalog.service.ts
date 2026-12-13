import { Injectable, BadRequestException, InternalServerErrorException, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { FirebaseService } from '../../firebase/firebase.service';
import { MasterProductStatus, Prisma } from '@prisma/client';
import * as admin from 'firebase-admin';

@Injectable()
export class CatalogService {
  private readonly logger = new Logger(CatalogService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly firebaseService: FirebaseService,
  ) {}

  // 1. إحصائيات الأدراج
  async getStats() {
    const counts = await this.prisma.masterProduct.groupBy({
      by: ['status'],
      _count: { status: true },
    });

    const stats = {
      needs_edit: 0,
      processed: 0,
      approved: 0,
      archived: 0,
    };

    counts.forEach((c) => {
      if (c.status === 'NEEDS_EDIT') stats.needs_edit = c._count.status;
      if (c.status === 'PROCESSED') stats.processed = c._count.status;
      if (c.status === 'APPROVED') stats.approved = c._count.status;
      if (c.status === 'ARCHIVED') stats.archived = c._count.status;
    });

    return stats;
  }

  // 2. جلب المنتجات والبحث
  async getProducts(status?: MasterProductStatus, search?: string) {
    const whereClause: Prisma.MasterProductWhereInput = {};

    if (status) {
      whereClause.status = status;
    }

    if (search) {
      whereClause.OR = [
        { nameAr: { contains: search, mode: 'insensitive' } },
        { nameEn: { contains: search, mode: 'insensitive' } },
        { barcode: { contains: search, mode: 'insensitive' } },
        { id: { contains: search, mode: 'insensitive' } },
      ];
    }

    return this.prisma.masterProduct.findMany({
      where: whereClause,
      include: { subCategory: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  // 3. إنشاء منتج جديد
  async createProduct(data: Prisma.MasterProductUncheckedCreateInput) {
    return this.prisma.masterProduct.create({
      data: {
        ...data,
        status: 'NEEDS_EDIT', // الحالة الافتراضية
      },
    });
  }

  // 4. تحديث حالة منتج واحد
  async updateStatus(id: string, status: MasterProductStatus) {
    await this.findOne(id);
    return this.prisma.masterProduct.update({
      where: { id },
      data: { status },
    });
  }

  // 5. تحديث حالة مجموعة منتجات (Bulk)
  async bulkUpdateStatus(ids: string[], status: MasterProductStatus) {
    return this.prisma.masterProduct.updateMany({
      where: { id: { in: ids } },
      data: { status },
    });
  }

  // 6. تعديل منتج
  async editProduct(id: string, data: Prisma.MasterProductUncheckedUpdateInput) {
    await this.findOne(id);
    return this.prisma.masterProduct.update({
      where: { id },
      data,
    });
  }

  // دالة مساعدة لجلب منتج واحد والتأكد من وجوده
  async findOne(id: string) {
    const product = await this.prisma.masterProduct.findUnique({ where: { id } });
    if (!product) {
      throw new NotFoundException(`Master Product with ID "${id}" not found`);
    }
    return product;
  }

  // ==========================================
  // الكود القديم الخاص برفع الصور (Upload)
  // ==========================================
  async uploadCatalogImage(file: any) {
    if (!file) {
      throw new BadRequestException('No image file provided');
    }

    try {
      const bucket = admin.storage(this.firebaseService.app).bucket();

      const originalFileName = `master_catalog/original_${Date.now()}_${file.originalname}`;
      const originalFile = bucket.file(originalFileName);
      
      await originalFile.save(file.buffer, {
        metadata: { contentType: file.mimetype },
      });

      const [originalUrl] = await originalFile.getSignedUrl({
        action: 'read',
        expires: '03-01-2500',
      });

      const processedUrl = originalUrl;

      return {
        message: 'Image uploaded successfully (Background removal skipped for now)',
        originalUrl,
        processedUrl,
      };

    } catch (error) {
      this.logger.error(`Upload failed: ${error.message}`);
      throw new InternalServerErrorException('Failed to upload image');
    }
  }
}
