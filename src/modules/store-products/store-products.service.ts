import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { Prisma, StoreProductStatus } from '@prisma/client';
import { v2 as cloudinary } from 'cloudinary';

@Injectable()
export class StoreProductsService {
  private readonly logger = new Logger(StoreProductsService.name);

  constructor(private readonly prisma: PrismaService) {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
    });
  }

  // ==========================================
  // Helpers
  // ==========================================

  private buildThumbnailUrl(url?: string | null): string | null {
    if (!url) return null;
    return url.replace('/upload/', '/upload/w_200,h_200,c_fill,q_auto,f_auto/');
  }

  private withThumbnail(product: any) {
    if (!product) return product;
    return {
      ...product,
      thumbnailUrl:
        product.thumbnailUrl || this.buildThumbnailUrl(product.imageUrl),
    };
  }

  private async getMerchantIdByFirebaseUid(
    firebaseUid: string,
  ): Promise<string> {
    const user = await this.prisma.user.findUnique({
      where: { firebaseUid },
      include: { merchant: true },
    });
    if (!user || !user.merchant) {
      throw new ForbiddenException('Merchant account not found');
    }
    return user.merchant.id;
  }

  // ==========================================
  // MERCHANT
  // ==========================================

  async merchantList(
    firebaseUid: string,
    filters?: { status?: StoreProductStatus },
  ) {
    const merchantId = await this.getMerchantIdByFirebaseUid(firebaseUid);
    const where: Prisma.StoreProductWhereInput = { merchantId };
    if (filters?.status) where.status = filters.status;

    const products = await this.prisma.storeProduct.findMany({
      where,
      include: { subCategory: true, masterProduct: true },
      orderBy: { createdAt: 'desc' },
    });
    return products.map((p) => this.withThumbnail(p));
  }

  async merchantGetOne(firebaseUid: string, id: string) {
    const merchantId = await this.getMerchantIdByFirebaseUid(firebaseUid);
    const product = await this.prisma.storeProduct.findFirst({
      where: { id, merchantId },
      include: { subCategory: true, masterProduct: true },
    });
    if (!product) throw new NotFoundException('Product not found');
    return this.withThumbnail(product);
  }

  async merchantCreate(firebaseUid: string, data: any) {
    const merchantId = await this.getMerchantIdByFirebaseUid(firebaseUid);

    if (data.subCategoryId) {
      const sub = await this.prisma.subCategory.findUnique({
        where: { id: data.subCategoryId },
      });
      if (!sub) throw new BadRequestException('Sub category not found');
    }

    if (data.masterProductId) {
      const mp = await this.prisma.masterProduct.findUnique({
        where: { id: data.masterProductId },
      });
      if (!mp) throw new BadRequestException('Master product not found');
    }

    const product = await this.prisma.storeProduct.create({
      data: {
        merchantId,
        name: data.name,
        nameEn: data.nameEn,
        description: data.description,
        price: data.price,
        oldPrice: data.oldPrice,
        discountPercent: data.discountPercent ?? 0,
        badge: data.badge,
        offerText: data.offerText,
        imageUrl: data.imageUrl,
        thumbnailUrl: this.buildThumbnailUrl(data.imageUrl),
        subCategoryId: data.subCategoryId,
        masterProductId: data.masterProductId,
        isAvailable: data.isAvailable ?? true,
        stockQuantity: data.stockQuantity ?? 0,
        status: 'PENDING',
      },
      include: { subCategory: true, masterProduct: true },
    });
    return this.withThumbnail(product);
  }

  async merchantUpdate(firebaseUid: string, id: string, data: any) {
    const merchantId = await this.getMerchantIdByFirebaseUid(firebaseUid);
    const existing = await this.prisma.storeProduct.findFirst({
      where: { id, merchantId },
    });
    if (!existing) throw new NotFoundException('Product not found');

    const updateData: any = { ...data };
    if (data.imageUrl) {
      updateData.thumbnailUrl = this.buildThumbnailUrl(data.imageUrl);
    }
    // لو المنتج كان APPROVED/REJECTED وعمل update → يرجع PENDING للمراجعة
    if (existing.status === 'APPROVED' || existing.status === 'REJECTED') {
      updateData.status = 'PENDING';
      updateData.rejectionReason = null;
    }

    const product = await this.prisma.storeProduct.update({
      where: { id },
      data: updateData,
      include: { subCategory: true, masterProduct: true },
    });
    return this.withThumbnail(product);
  }

  async merchantDelete(firebaseUid: string, id: string) {
    const merchantId = await this.getMerchantIdByFirebaseUid(firebaseUid);
    const existing = await this.prisma.storeProduct.findFirst({
      where: { id, merchantId },
    });
    if (!existing) throw new NotFoundException('Product not found');

    // Soft delete → OUT_OF_STOCK + isAvailable false
    return this.prisma.storeProduct.update({
      where: { id },
      data: { isAvailable: false, status: 'OUT_OF_STOCK' },
    });
  }

  // ==========================================
  // ADMIN
  // ==========================================

  async adminList(filters?: {
    status?: StoreProductStatus;
    merchantId?: string;
    subCategoryId?: string;
  }) {
    const where: Prisma.StoreProductWhereInput = {};
    if (filters?.status) where.status = filters.status;
    if (filters?.merchantId) where.merchantId = filters.merchantId;
    if (filters?.subCategoryId) where.subCategoryId = filters.subCategoryId;

    const products = await this.prisma.storeProduct.findMany({
      where,
      include: {
        merchant: { select: { id: true, storeName: true, storeType: true } },
        subCategory: true,
        masterProduct: true,
      },
      orderBy: { createdAt: 'desc' },
    });
    return products.map((p) => this.withThumbnail(p));
  }

  async adminGetOne(id: string) {
    const product = await this.prisma.storeProduct.findUnique({
      where: { id },
      include: {
        merchant: { select: { id: true, storeName: true, storeType: true } },
        subCategory: true,
        masterProduct: true,
      },
    });
    if (!product) throw new NotFoundException('Product not found');
    return this.withThumbnail(product);
  }

  async adminApprove(id: string) {
    await this.adminGetOne(id);
    return this.prisma.storeProduct.update({
      where: { id },
      data: { status: 'APPROVED', rejectionReason: null },
    });
  }

  async adminReject(id: string, reason: string) {
    if (!reason || reason.trim().length === 0) {
      throw new BadRequestException('rejectionReason is required');
    }
    await this.adminGetOne(id);
    return this.prisma.storeProduct.update({
      where: { id },
      data: { status: 'REJECTED', rejectionReason: reason },
    });
  }

  async adminBulkApprove(ids: string[]) {
    if (!ids?.length) throw new BadRequestException('No IDs provided');
    return this.prisma.storeProduct.updateMany({
      where: { id: { in: ids } },
      data: { status: 'APPROVED', rejectionReason: null },
    });
  }

  async adminBulkReject(ids: string[], reason: string) {
    if (!ids?.length) throw new BadRequestException('No IDs provided');
    if (!reason || reason.trim().length === 0) {
      throw new BadRequestException('rejectionReason is required');
    }
    return this.prisma.storeProduct.updateMany({
      where: { id: { in: ids } },
      data: { status: 'REJECTED', rejectionReason: reason },
    });
  }

  async adminSetOutOfStock(id: string) {
    await this.adminGetOne(id);
    return this.prisma.storeProduct.update({
      where: { id },
      data: { isAvailable: false, status: 'OUT_OF_STOCK' },
    });
  }

  // ==========================================
  // PUBLIC
  // ==========================================

  async publicListByStore(storeId: string) {
    const products = await this.prisma.storeProduct.findMany({
      where: {
        merchantId: storeId,
        status: 'APPROVED',
        isAvailable: true,
      },
      include: { subCategory: true },
      orderBy: { createdAt: 'desc' },
    });
    return products.map((p) => this.withThumbnail(p));
  }

  async publicGetOne(id: string) {
    const product = await this.prisma.storeProduct.findUnique({
      where: { id },
      include: {
        subCategory: true,
        merchant: { select: { id: true, storeName: true } },
      },
    });
    if (
      !product ||
      product.status !== 'APPROVED' ||
      !product.isAvailable
    ) {
      throw new NotFoundException('Product not found');
    }
    return this.withThumbnail(product);
  }

  // ==========================================
  // UPLOAD
  // ==========================================

  async uploadProductImage(file: any) {
    if (!file) throw new BadRequestException('No image file provided');
    try {
      const result: any = await new Promise((resolve, reject) => {
        const uploadStream = cloudinary.uploader.upload_stream(
          { folder: 'store_products' },
          (error, result) => (error ? reject(error) : resolve(result)),
        );
        uploadStream.end(file.buffer);
      });

      return {
        message: 'Image uploaded successfully',
        imageUrl: result.secure_url,
        thumbnailUrl: this.buildThumbnailUrl(result.secure_url),
      };
    } catch (error: any) {
      this.logger.error(`Upload failed: ${error.message}`);
      throw new BadRequestException('Failed to upload image');
    }
  }
}
