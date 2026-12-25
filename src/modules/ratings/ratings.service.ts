import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class RatingsService {
  constructor(private readonly prisma: PrismaService) {}

  private async getCustomerByUid(uid: string) {
    const user = await this.prisma.user.findUnique({
      where: { firebaseUid: uid },
      include: { customer: true },
    });
    if (!user?.customer) throw new ForbiddenException('Customer not found');
    return user.customer;
  }

  async create(
    uid: string,
    data: {
      orderId: string;
      stars: number;
      comment?: string;
      merchantId?: string;
      captainId?: string;
    },
  ) {
    const customer = await this.getCustomerByUid(uid);

    if (!data?.orderId || !UUID_REGEX.test(data.orderId)) {
      throw new BadRequestException('Valid orderId is required');
    }

    const stars = Number(data.stars);
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
      throw new BadRequestException('stars must be an integer between 1 and 5');
    }

    const order = await this.prisma.order.findUnique({
      where: { id: data.orderId },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (order.customerId !== customer.id) {
      throw new ForbiddenException('Access denied');
    }
    if (order.status !== 'DELIVERED') {
      throw new BadRequestException('Order must be DELIVERED to rate');
    }

    const existing = await this.prisma.rating.findFirst({
      where: { orderId: order.id },
    });
    if (existing) {
      throw new ConflictException('Rating already exists for this order');
    }

    const merchantId = data.merchantId || order.merchantId;
    const captainId =
      data.captainId !== undefined ? data.captainId : order.captainId;

    if (merchantId && !UUID_REGEX.test(merchantId)) {
      throw new BadRequestException('Invalid merchantId');
    }
    if (captainId && !UUID_REGEX.test(captainId)) {
      throw new BadRequestException('Invalid captainId');
    }

    const rating = await this.prisma.rating.create({
      data: {
        orderId: order.id,
        customerId: customer.id,
        merchantId: merchantId || null,
        captainId: captainId || null,
        stars,
        comment: data.comment?.trim() || null,
      },
    });

    if (merchantId) {
      await this.recalculateMerchantRating(merchantId);
    }
    if (captainId) {
      await this.recalculateCaptainRating(captainId);
    }

    return rating;
  }

  private async recalculateMerchantRating(merchantId: string) {
    const agg = await this.prisma.rating.aggregate({
      where: { merchantId },
      _avg: { stars: true },
    });
    await this.prisma.merchant.update({
      where: { id: merchantId },
      data: { rating: agg._avg.stars ?? 0 },
    });
  }

  private async recalculateCaptainRating(captainId: string) {
    const agg = await this.prisma.rating.aggregate({
      where: { captainId },
      _avg: { stars: true },
    });
    await this.prisma.captain.update({
      where: { id: captainId },
      data: { rating: agg._avg.stars ?? 0 },
    });
  }

  async listByMerchant(merchantId: string, page = 1, limit = 20) {
    if (!UUID_REGEX.test(merchantId)) {
      throw new NotFoundException('Merchant not found');
    }
    const merchant = await this.prisma.merchant.findUnique({
      where: { id: merchantId },
      select: { id: true, rating: true },
    });
    if (!merchant) throw new NotFoundException('Merchant not found');

    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      this.prisma.rating.findMany({
        where: { merchantId },
        include: {
          customer: { select: { user: { select: { name: true } } } },
          order: { select: { id: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.rating.count({ where: { merchantId } }),
    ]);

    return {
      merchantId,
      averageRating: merchant.rating,
      items: items.map((r) => ({
        id: r.id,
        stars: r.stars,
        comment: r.comment,
        createdAt: r.createdAt,
        customerName: r.customer?.user?.name ?? 'Customer',
        orderId: r.orderId,
      })),
      total,
      page,
      limit,
    };
  }

  async listByCaptain(captainId: string, page = 1, limit = 20) {
    if (!UUID_REGEX.test(captainId)) {
      throw new NotFoundException('Captain not found');
    }
    const captain = await this.prisma.captain.findUnique({
      where: { id: captainId },
      select: { id: true, rating: true },
    });
    if (!captain) throw new NotFoundException('Captain not found');

    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      this.prisma.rating.findMany({
        where: { captainId },
        include: {
          customer: { select: { user: { select: { name: true } } } },
          order: { select: { id: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.rating.count({ where: { captainId } }),
    ]);

    return {
      captainId,
      averageRating: captain.rating,
      items: items.map((r) => ({
        id: r.id,
        stars: r.stars,
        comment: r.comment,
        createdAt: r.createdAt,
        customerName: r.customer?.user?.name ?? 'Customer',
        orderId: r.orderId,
      })),
      total,
      page,
      limit,
    };
  }
}
