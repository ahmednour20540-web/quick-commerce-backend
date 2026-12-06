import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CaptainStatus, Prisma } from '@prisma/client';

@Injectable()
export class CaptainsService {
  constructor(private readonly prisma: PrismaService) {}

  // جلب بيانات الكابتن
  async findOne(id: string) {
    const captain = await this.prisma.captain.findUnique({
      where: { id },
      include: { user: true },
    });
    if (!captain) throw new NotFoundException('Captain not found');
    return captain;
  }

  // تحديث حالة الكابتن (متاح / مشغول / أوفلاين)
  async updateStatus(id: string, status: CaptainStatus) {
    await this.findOne(id);
    return this.prisma.captain.update({
      where: { id },
      data: { currentStatus: status },
    });
  }

  // إضافة كابتن للمفضلة
  async addFavorite(customerId: string, captainId: string) {
    try {
      return await this.prisma.favoriteCaptain.create({
        data: { customerId, captainId },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Captain already in favorites');
      }
      throw error;
    }
  }

  // جلب الكباتن المفضلين للعميل
  async getFavorites(customerId: string) {
    return this.prisma.favoriteCaptain.findMany({
      where: { customerId },
      include: { captain: { include: { user: true } } },
    });
  }

  // إزالة كابتن من المفضلة
  async removeFavorite(customerId: string, captainId: string) {
    return this.prisma.favoriteCaptain.delete({
      where: {
        customerId_captainId: { customerId, captainId },
      },
    });
  }
}
