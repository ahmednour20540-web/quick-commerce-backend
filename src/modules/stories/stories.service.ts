import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { StoryMediaType, StoryStatus } from '@prisma/client';
import { v2 as cloudinary } from 'cloudinary';

@Injectable()
export class StoriesService {
  private readonly logger = new Logger(StoriesService.name);

  constructor(private readonly prisma: PrismaService) {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
    });
  }

  private async getMerchantByUid(uid: string) {
    const user = await this.prisma.user.findUnique({
      where: { firebaseUid: uid },
      include: { merchant: true },
    });
    if (!user?.merchant) throw new ForbiddenException('Merchant not found');
    return user.merchant;
  }

  private async getCustomerByUid(uid: string) {
    const user = await this.prisma.user.findUnique({
      where: { firebaseUid: uid },
      include: { customer: true },
    });
    if (!user?.customer) throw new ForbiddenException('Customer not found');
    return user.customer;
  }

  private async validateLinkedProduct(productId: string, merchantId: string) {
    const product = await this.prisma.storeProduct.findUnique({
      where: { id: productId },
      include: { merchant: { select: { status: true, isOpen: true } } },
    });
    if (!product) throw new NotFoundException('Linked product not found');
    if (product.merchantId !== merchantId) {
      throw new BadRequestException('Product does not belong to your store');
    }
    if (product.status !== 'APPROVED' || !product.isAvailable) {
      throw new BadRequestException('Linked product must be APPROVED and available');
    }
    if (product.merchant.status !== 'APPROVED') {
      throw new BadRequestException('Store is not approved');
    }
    return product;
  }

  async merchantList(uid: string) {
    const merchant = await this.getMerchantByUid(uid);
    return this.prisma.story.findMany({
      where: { merchantId: merchant.id },
      include: { storyViews: { select: { id: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async merchantGetOne(uid: string, id: string) {
    const merchant = await this.getMerchantByUid(uid);
    const story = await this.prisma.story.findFirst({
      where: { id, merchantId: merchant.id },
    });
    if (!story) throw new NotFoundException('Story not found');
    return story;
  }

  async merchantCreate(uid: string, data: {
    mediaUrl: string;
    thumbnailUrl?: string;
    mediaType: StoryMediaType;
    caption?: string;
    linkedProductId?: string;
  }) {
    const merchant = await this.getMerchantByUid(uid);
    if (!data.mediaUrl) throw new BadRequestException('mediaUrl is required');
    if (!data.mediaType) throw new BadRequestException('mediaType is required');
    if (data.mediaType === 'VIDEO' && !data.thumbnailUrl) {
      throw new BadRequestException('thumbnailUrl is required for VIDEO stories');
    }
    if (data.linkedProductId) {
      await this.validateLinkedProduct(data.linkedProductId, merchant.id);
    }
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    return this.prisma.story.create({
      data: {
        merchantId: merchant.id,
        mediaUrl: data.mediaUrl,
        thumbnailUrl: data.thumbnailUrl,
        mediaType: data.mediaType,
        caption: data.caption,
        linkedProductId: data.linkedProductId,
        expiresAt,
        status: 'PENDING',
      },
    });
  }

  async merchantUpdate(uid: string, id: string, data: {
    caption?: string;
    linkedProductId?: string;
  }) {
    const merchant = await this.getMerchantByUid(uid);
    const story = await this.prisma.story.findFirst({
      where: { id, merchantId: merchant.id },
    });
    if (!story) throw new NotFoundException('Story not found');
    if (data.linkedProductId) {
      await this.validateLinkedProduct(data.linkedProductId, merchant.id);
    }
    return this.prisma.story.update({
      where: { id },
      data: {
        caption: data.caption ?? story.caption,
        linkedProductId: data.linkedProductId ?? story.linkedProductId,
        status: 'PENDING',
        rejectionReason: null,
      },
    });
  }

  async merchantDelete(uid: string, id: string) {
    const merchant = await this.getMerchantByUid(uid);
    const story = await this.prisma.story.findFirst({
      where: { id, merchantId: merchant.id },
    });
    if (!story) throw new NotFoundException('Story not found');
    return this.prisma.story.delete({ where: { id } });
  }

  async adminList(status?: StoryStatus, merchantId?: string) {
    const where: any = {};
    if (status) where.status = status;
    if (merchantId) where.merchantId = merchantId;
    return this.prisma.story.findMany({
      where,
      include: {
        merchant: { select: { id: true, storeName: true, logoUrl: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  async adminGetOne(id: string) {
    const story = await this.prisma.story.findUnique({
      where: { id },
      include: {
        merchant: { select: { id: true, storeName: true, logoUrl: true } },
      },
    });
    if (!story) throw new NotFoundException('Story not found');
    return story;
  }

  async adminApprove(id: string) {
    await this.adminGetOne(id);
    return this.prisma.story.update({
      where: { id },
      data: { status: 'APPROVED', rejectionReason: null },
    });
  }

  async adminReject(id: string, reason: string) {
    if (!reason || reason.trim().length === 0) {
      throw new BadRequestException('rejectionReason is required');
    }
    await this.adminGetOne(id);
    return this.prisma.story.update({
      where: { id },
      data: { status: 'REJECTED', rejectionReason: reason },
    });
  }

  async publicList() {
    const now = new Date();
    const stories = await this.prisma.story.findMany({
      where: {
        status: 'APPROVED',
        expiresAt: { gt: now },
      },
      include: {
        merchant: {
          select: {
            id: true,
            storeName: true,
            logoUrl: true,
            brandColorHex: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const grouped = new Map<string, {
      merchant: {
        id: string;
        storeName: string;
        logoUrl: string | null;
        brandColorHex: string | null;
      };
      stories: any[];
    }>();

    for (const story of stories) {
      const m = story.merchant;
      const { merchant, ...storyData } = story;
      if (!grouped.has(m.id)) {
        grouped.set(m.id, { merchant: m, stories: [] });
      }
      grouped.get(m.id)!.stories.push(storyData);
    }
    return Array.from(grouped.values());
  }

  async publicViewStory(uid: string, storyId: string) {
    const customer = await this.getCustomerByUid(uid);
    const story = await this.prisma.story.findFirst({
      where: {
        id: storyId,
        status: 'APPROVED',
        expiresAt: { gt: new Date() },
      },
    });
    if (!story) throw new NotFoundException('Story not found or expired');

    const existing = await this.prisma.storyView.findFirst({
      where: { storyId, customerId: customer.id },
    });
    if (existing) {
      return { message: 'Already viewed', viewCounted: false };
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.storyView.create({
        data: { storyId, customerId: customer.id },
      });
      await tx.story.update({
        where: { id: storyId },
        data: { views: { increment: 1 } },
      });
    });
    return { message: 'View recorded', viewCounted: true };
  }

  async publicClickStory(uid: string, storyId: string) {
    await this.getCustomerByUid(uid);
    const story = await this.prisma.story.findFirst({
      where: {
        id: storyId,
        status: 'APPROVED',
        expiresAt: { gt: new Date() },
      },
    });
    if (!story) throw new NotFoundException('Story not found or expired');

    await this.prisma.story.update({
      where: { id: storyId },
      data: { clicks: { increment: 1 } },
    });
    return {
      message: 'Click recorded',
      linkedProductId: story.linkedProductId,
    };
  }

  async uploadStoryMedia(file: any, mediaType: 'IMAGE' | 'VIDEO' = 'IMAGE') {
    if (!file) throw new BadRequestException('No file provided');
    try {
      const folder = mediaType === 'VIDEO' ? 'stories/videos' : 'stories/images';
      const uploadOptions: any = {
        folder,
        resource_type: mediaType === 'VIDEO' ? 'video' : 'image',
      };
      if (mediaType === 'VIDEO') {
        uploadOptions.eager = [{ width: 400, height: 400, crop: 'fill' }];
      }

      const result: any = await new Promise((resolve, reject) => {
        const uploadStream = cloudinary.uploader.upload_stream(
          uploadOptions,
          (error, result) => (error ? reject(error) : resolve(result)),
        );
        uploadStream.end(file.buffer);
      });

      let thumbnailUrl: string | null = null;
      if (mediaType === 'VIDEO') {
        thumbnailUrl =
          result.eager?.[0]?.secure_url ||
          result.secure_url.replace(/\.(mp4|mov|webm)$/i, '.jpg');
      } else {
        thumbnailUrl = result.secure_url.replace(
          '/upload/',
          '/upload/w_400,h_400,c_fill,q_auto,f_auto/',
        );
      }

      return {
        message: 'Media uploaded successfully',
        mediaUrl: result.secure_url,
        thumbnailUrl,
        mediaType,
      };
    } catch (error: any) {
      this.logger.error(`Upload failed: ${error.message}`);
      throw new BadRequestException('Failed to upload story media');
    }
  }
}
