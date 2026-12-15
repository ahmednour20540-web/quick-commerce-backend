import { Injectable, BadRequestException, InternalServerErrorException, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { MasterProductStatus, Prisma } from '@prisma/client';
import { v2 as cloudinary } from 'cloudinary';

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

  // ===== Helpers =====

  /**
   * بناء رابط thumbnail (200x200) من رابط Cloudinary.
   * بنضيف transformation بعد /upload/ مباشرة.
   */
  private buildThumbnailUrl(url: string | null | undefined): string | null {
    if (!url) return null;
    return url.replace('/upload/', '/upload/w_200,h_200,c_fill,q_auto/');
  }

  /**
   * يضيف حقل thumbnailUrl لأي منتج قبل ما يرجعه للعميل.
   */
  private withThumbnail(product: any) {
    if (!product) return product;
    const baseUrl = product.processedImageUrl || product.originalImageUrl;
    return {
      ...product,
      thumbnailUrl: this.buildThumbnailUrl(baseUrl),
    };
  }

  // ===== 1. إحصائيات =====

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

  // ===== 2. جلب المنتجات =====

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
    const products = await this.prisma.masterProduct.findMany({
      where: whereClause,
      include: { subCategory: true },
      orderBy: { createdAt: 'desc' },
    });
    return products.map((p) => this.withThumbnail(p));
  }

  // ===== 3. إنشاء منتج =====

  async createProduct(data: Prisma.MasterProductUncheckedCreateInput) {
    const product = await this.prisma.masterProduct.create({
      data: { ...data, status: 'NEEDS_EDIT' },
    });
    return this.withThumbnail(product);
  }

  // ===== 4. تحديث حالة =====

  async updateStatus(id: string, status: MasterProductStatus) {
    await this.findOne(id);
    return this.prisma.masterProduct.update({ where: { id }, data: { status } });
  }

  // ===== 5. تحديث مجموعة =====

  async bulkUpdateStatus(ids: string[], status: MasterProductStatus) {
    return this.prisma.masterProduct.updateMany({
      where: { id: { in: ids } },
      data: { status },
    });
  }

  // ===== 6. تعديل منتج =====

  async editProduct(id: string, data: Prisma.MasterProductUncheckedUpdateInput) {
    await this.findOne(id);
    const product = await this.prisma.masterProduct.update({ where: { id }, data });
    return this.withThumbnail(product);
  }

  async findOne(id: string) {
    const product = await this.prisma.masterProduct.findUnique({ where: { id } });
    if (!product) throw new NotFoundException(`Master Product with ID "${id}" not found`);
    return this.withThumbnail(product);
  }

  // ===== 7. رفع الصورة =====

  async uploadCatalogImage(file: any, process: boolean = false) {
    if (!file) throw new BadRequestException('No image file provided');

    try {
      const uploadOptions: any = {
        folder: 'master_catalog/original',
      };

      if (process) {
        uploadOptions.eager = [{ effect: 'background_removal' }];
      }

      const originalResult: any = await new Promise((resolve, reject) => {
        const uploadStream = cloudinary.uploader.upload_stream(
          uploadOptions,
          (error, result) => (error ? reject(error) : resolve(result)),
        );
        uploadStream.end(file.buffer);
      });

      const originalUrl = originalResult.secure_url;
      let processedUrl = originalUrl;

      // استخدام eager result مباشرة (بدون إعادة معالجة)
      if (process && originalResult.eager && originalResult.eager.length > 0) {
        processedUrl = originalResult.eager[0].secure_url;
      }

      return {
        message: process
          ? 'Image uploaded and processed successfully'
          : 'Image uploaded successfully (not processed)',
        originalUrl,
        processedUrl,
        thumbnailUrl: this.buildThumbnailUrl(processedUrl),
      };
    } catch (error) {
      this.logger.error(`Upload failed: ${error.message}`);
      throw new InternalServerErrorException('Failed to upload image to Cloudinary');
    }
  }

  // ===== 8. معالجة صورة منتج موجود =====

  async processProductImage(id: string) {
    const product = await this.findOne(id);

    if (!product.originalImageUrl) {
      throw new BadRequestException('Product has no original image to process');
    }

    try {
      this.logger.log(`Processing image for product ${id}...`);

      const result: any = await cloudinary.uploader.upload(product.originalImageUrl, {
        folder: 'master_catalog/processed',
        eager: [{ effect: 'background_removal' }],
      });

      // استخدام eager result مباشرة
      const processedUrl =
        result.eager && result.eager.length > 0
          ? result.eager[0].secure_url
          : cloudinary.url(result.public_id, {
              effect: 'background_removal',
              type: 'upload',
              resource_type: 'image',
            });

      const updated = await this.prisma.masterProduct.update({
        where: { id },
        data: {
          processedImageUrl: processedUrl,
          status: 'PROCESSED',
        },
      });

      this.logger.log(`Image processed successfully for product ${id}`);
      return this.withThumbnail(updated);
    } catch (error) {
      this.logger.error(`Processing failed for product ${id}: ${error.message}`);
      throw new InternalServerErrorException('Failed to process image');
    }
  }

  // ===== 9. معالجة جماعية =====

  async bulkProcessImages(ids: string[]) {
    if (!ids || ids.length === 0) {
      throw new BadRequestException('No product IDs provided');
    }

    const results = {
      total: ids.length,
      success: 0,
      failed: 0,
      failedIds: [] as string[],
    };

    for (const id of ids) {
      try {
        await this.processProductImage(id);
        results.success++;
      } catch (error) {
        this.logger.warn(`Failed to process product ${id}: ${error.message}`);
        results.failed++;
        results.failedIds.push(id);
      }
    }

    return {
      message: 'Bulk processing completed',
      ...results,
    };
  }
}
