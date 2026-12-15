import { Injectable, BadRequestException, InternalServerErrorException, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { MasterProductStatus, Prisma } from '@prisma/client';
import { v2 as cloudinary } from 'cloudinary';
import { removeBackground } from '@imgly/background-removal-node';

@Injectable()
export class CatalogService {
  private readonly logger = new Logger(CatalogService.name);

  constructor(private readonly prisma: PrismaService) {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
    });
  }

  // 1. إحصائيات
  async getStats() {
    const counts = await this.prisma.masterProduct.groupBy({
      by: ['status'],
      _count: { status: true },
    });
    const stats = { needs_edit: 0, processed: 0, approved: 0, archived: 0 };
    counts.forEach((c) => {
      if (c.status === 'NEEDS_EDIT') stats.needs_edit = c._count.status;
      if (c.status === 'PROCESSED') stats.processed = c._count.status;
      if (c.status === 'APPROVED') stats.approved = c._count.status;
      if (c.status === 'ARCHIVED') stats.archived = c._count.status;
    });
    return stats;
  }

  // 2. جلب المنتجات
  async getProducts(status?: MasterProductStatus, search?: string) {
    const whereClause: Prisma.MasterProductWhereInput = {};
    if (status) whereClause.status = status;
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

  // 3. إنشاء منتج
  async createProduct(data: Prisma.MasterProductUncheckedCreateInput) {
    return this.prisma.masterProduct.create({
      data: { ...data, status: 'NEEDS_EDIT' },
    });
  }

  // 4. تحديث حالة
  async updateStatus(id: string, status: MasterProductStatus) {
    await this.findOne(id);
    return this.prisma.masterProduct.update({ where: { id }, data: { status } });
  }

  // 5. تحديث مجموعة
  async bulkUpdateStatus(ids: string[], status: MasterProductStatus) {
    return this.prisma.masterProduct.updateMany({
      where: { id: { in: ids } },
      data: { status },
    });
  }

  // 6. تعديل منتج
  async editProduct(id: string, data: Prisma.MasterProductUncheckedUpdateInput) {
    await this.findOne(id);
    return this.prisma.masterProduct.update({ where: { id }, data });
  }

  async findOne(id: string) {
    const product = await this.prisma.masterProduct.findUnique({ where: { id } });
    if (!product) throw new NotFoundException(`Master Product with ID "${id}" not found`);
    return product;
  }

  // 7. رفع الصور + إزالة الخلفية
  async uploadCatalogImage(file: any) {
    if (!file) throw new BadRequestException('No image file provided');

    try {
      // 1. رفع الصورة الأصلية
      const originalResult: any = await new Promise((resolve, reject) => {
        const uploadStream = cloudinary.uploader.upload_stream(
          { folder: 'master_catalog/original' },
          (error, result) => (error ? reject(error) : resolve(result)),
        );
        uploadStream.end(file.buffer);
      });

      // 2. إزالة الخلفية (محاولة)
      let processedUrl = originalResult.secure_url;
      try {
        this.logger.log('Removing background...');
        const inputBlob = new Blob([file.buffer], { type: file.mimetype });
        const resultBlob = await removeBackground(inputBlob);
        const processedBuffer = Buffer.from(await resultBlob.arrayBuffer());

        const processedResult: any = await new Promise((resolve, reject) => {
          const uploadStream = cloudinary.uploader.upload_stream(
            { folder: 'master_catalog/processed' },
            (error, result) => (error ? reject(error) : resolve(result)),
          );
          uploadStream.end(processedBuffer);
        });
        processedUrl = processedResult.secure_url;
      } catch (bgError) {
        this.logger.warn(`Background removal failed: ${bgError.message}. Using original.`);
      }

      return {
        message: 'Image uploaded successfully',
        originalUrl: originalResult.secure_url,
        processedUrl: processedUrl,
      };
    } catch (error) {
      this.logger.error(`Upload failed: ${error.message}`);
      throw new InternalServerErrorException('Failed to upload image to Cloudinary');
    }
  }
}
