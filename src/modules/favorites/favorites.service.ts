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
export class FavoritesService {
  constructor(private readonly prisma: PrismaService) {}

  private async getCustomerByUid(uid: string) {
    const user = await this.prisma.user.findUnique({
      where: { firebaseUid: uid },
      include: { customer: true },
    });
    if (!user?.customer) throw new ForbiddenException('Customer not found');
    return user.customer;
  }

  async list(uid: string) {
    const customer = await this.getCustomerByUid(uid);

    return this.prisma.favorite.findMany({
      where: { customerId: customer.id },
      include: {
        merchant: {
          select: {
            id: true,
            storeName: true,
            logoUrl: true,
            coverImageUrl: true,
            rating: true,
            deliveryFee: true,
            minOrderAmount: true,
            isOpen: true,
            status: true,
            storeType: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async add(uid: string, merchantId: string) {
    const customer = await this.getCustomerByUid(uid);

    if (!merchantId || !UUID_REGEX.test(merchantId)) {
      throw new BadRequestException('Valid merchantId is required');
    }

    const merchant = await this.prisma.merchant.findUnique({
      where: { id: merchantId },
      select: { id: true },
    });
    if (!merchant) throw new NotFoundException('Merchant not found');

    const existing = await this.prisma.favorite.findUnique({
      where: {
        customerId_merchantId: {
          customerId: customer.id,
          merchantId,
        },
      },
    });
    if (existing) {
      throw new ConflictException('Merchant already in favorites');
    }

    return this.prisma.favorite.create({
      data: {
        customerId: customer.id,
        merchantId,
      },
    });
  }

  async remove(uid: string, merchantId: string) {
    const customer = await this.getCustomerByUid(uid);

    if (!merchantId || !UUID_REGEX.test(merchantId)) {
      throw new NotFoundException('Favorite not found');
    }

    const favorite = await this.prisma.favorite.findUnique({
      where: {
        customerId_merchantId: {
          customerId: customer.id,
          merchantId,
        },
      },
    });
    if (!favorite) throw new NotFoundException('Favorite not found');

    return this.prisma.favorite.delete({
      where: { id: favorite.id },
    });
  }
}
