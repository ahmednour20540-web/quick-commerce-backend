import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { v2 as cloudinary } from 'cloudinary';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ALLOWED_PLACEMENTS = ['HOME', 'STORE', 'EMPTY_CART', 'ALL'] as const;
type BannerPlacement = (typeof ALLOWED_PLACEMENTS)[number];

@Injectable()
export class BannersService {
  private readonly logger = new Logger(BannersService.name);

  constructor(private readonly prisma: PrismaService) {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
    });
  }

  private normalizePlacement(raw: any): BannerPlacement {
    if (raw === undefined || raw === null) return 'ALL';
    const upper = String(raw).trim().toUpperCase();
    if (!ALLOWED_PLACEMENTS.includes(upper as BannerPlacement)) {
      throw new BadRequestException(
        `placement يجب أن يكون واحدًا من: ${ALLOWED_PLACEMENTS.join(' | ')}`,
      );
    }
    return upper as BannerPlacement;
  }

  async uploadBannerImage(file: any) {
    if (!file) throw new BadRequestException('No file provided');
    try {
      const result: any = await new Promise((resolve, reject) => {
        const uploadStream = cloudinary.uploader.upload_stream(
          { folder: 'banners', resource_type: 'image' },
          (error, result) => (error ? reject(error) : resolve(result)),
        );
        uploadStream.end(file.buffer);
      });

      return {
        message: 'Banner uploaded successfully',
        imageUrl: result.secure_url,
      };
    } catch (error: any) {
      this.logger.error(`Banner upload failed: ${error.message}`);
      throw new BadRequestException('Failed to upload banner image');
    }
  }

  /**
   * Public list — supports optional placement filter.
   * - If placement=HOME/STORE/EMPTY_CART → returns banners with placement = ALL or placement = requested.
   * - If placement omitted → returns all active banners (backward compatible).
   */
  async publicList(placement?: string) {
    const now = new Date();

    let placementWhere: any = {};
    if (placement !== undefined && placement !== null && placement !== '') {
      const upper = String(placement).trim().toUpperCase();
      if (!ALLOWED_PLACEMENTS.includes(upper as BannerPlacement)) {
        throw new BadRequestException(
          `placement يجب أن يكون واحدًا من: ${ALLOWED_PLACEMENTS.join(' | ')}`,
        );
      }
      if (upper === 'ALL') {
        // explicit ALL = no filter
        placementWhere = {};
      } else {
        placementWhere = { placement: { in: ['ALL', upper] } };
      }
    }

    return this.prisma.banner.findMany({
      where: {
        isActive: true,
        AND: [
          { OR: [{ startDate: null }, { startDate: { lte: now } }] },
          { OR: [{ endDate: null }, { endDate: { gte: now } }] },
        ],
        ...placementWhere,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async adminList() {
    return this.prisma.banner.findMany({
      orderBy: { createdAt: 'desc' },
    });
  }

  async adminCreate(data: {
    imageUrl: string;
    targetLink?: string;
    placement?: string;
    isActive?: boolean;
    startDate?: string | Date;
    endDate?: string | Date;
  }) {
    if (!data?.imageUrl || !String(data.imageUrl).trim()) {
      throw new BadRequestException('imageUrl is required');
    }

    const placement = this.normalizePlacement(data.placement);

    const startDate = data.startDate ? new Date(data.startDate) : null;
    const endDate = data.endDate ? new Date(data.endDate) : null;

    if (startDate && isNaN(startDate.getTime())) {
      throw new BadRequestException('Invalid startDate');
    }
    if (endDate && isNaN(endDate.getTime())) {
      throw new BadRequestException('Invalid endDate');
    }
    if (startDate && endDate && startDate > endDate) {
      throw new BadRequestException('startDate must be before endDate');
    }

    return this.prisma.banner.create({
      data: {
        imageUrl: String(data.imageUrl).trim(),
        targetLink: data.targetLink?.trim() || null,
        placement,
        isActive: data.isActive ?? true,
        startDate,
        endDate,
      },
    });
  }

  private async getBannerOrThrow(id: string) {
    if (!UUID_REGEX.test(id)) {
      throw new NotFoundException('Banner not found');
    }
    const banner = await this.prisma.banner.findUnique({ where: { id } });
    if (!banner) throw new NotFoundException('Banner not found');
    return banner;
  }

  async adminUpdate(
    id: string,
    data: {
      imageUrl?: string;
      targetLink?: string | null;
      placement?: string;
      isActive?: boolean;
      startDate?: string | Date | null;
      endDate?: string | Date | null;
    },
  ) {
    const banner = await this.getBannerOrThrow(id);

    const updateData: any = {};

    if (data.imageUrl !== undefined) {
      if (!String(data.imageUrl).trim()) {
        throw new BadRequestException('imageUrl cannot be empty');
      }
      updateData.imageUrl = String(data.imageUrl).trim();
    }

    if (data.targetLink !== undefined) {
      updateData.targetLink =
        data.targetLink === null || data.targetLink === ''
          ? null
          : String(data.targetLink).trim();
    }

    if (data.placement !== undefined) {
      updateData.placement = this.normalizePlacement(data.placement);
    }

    if (data.isActive !== undefined) {
      updateData.isActive = Boolean(data.isActive);
    }

    const nextStart =
      data.startDate !== undefined
        ? data.startDate === null
          ? null
          : new Date(data.startDate)
        : banner.startDate;

    const nextEnd =
      data.endDate !== undefined
        ? data.endDate === null
          ? null
          : new Date(data.endDate)
        : banner.endDate;

    if (nextStart && isNaN(nextStart.getTime())) {
      throw new BadRequestException('Invalid startDate');
    }
    if (nextEnd && isNaN(nextEnd.getTime())) {
      throw new BadRequestException('Invalid endDate');
    }
    if (nextStart && nextEnd && nextStart > nextEnd) {
      throw new BadRequestException('startDate must be before endDate');
    }

    if (data.startDate !== undefined) updateData.startDate = nextStart;
    if (data.endDate !== undefined) updateData.endDate = nextEnd;

    return this.prisma.banner.update({
      where: { id },
      data: updateData,
    });
  }

  async adminDelete(id: string) {
    await this.getBannerOrThrow(id);
    await this.prisma.banner.delete({ where: { id } });
    return { message: 'Banner deleted successfully' };
  }
}
