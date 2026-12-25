import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class PromoCodesService {
  constructor(private readonly prisma: PrismaService) {}

  private validateDiscountType(type: string) {
    const upper = String(type || '').toUpperCase();
    if (!['PERCENTAGE', 'FIXED'].includes(upper)) {
      throw new BadRequestException(
        'discountType must be PERCENTAGE or FIXED',
      );
    }
    return upper;
  }

  async adminList() {
    return this.prisma.promoCode.findMany({
      orderBy: { createdAt: 'desc' },
    });
  }

  async adminCreate(data: {
    code: string;
    discountType: string;
    discountValue: number;
    maxUses: number;
    expiryDate: string | Date;
    status?: string;
  }) {
    if (!data?.code || !String(data.code).trim()) {
      throw new BadRequestException('code is required');
    }
    const code = String(data.code).trim().toUpperCase();

    const discountType = this.validateDiscountType(data.discountType);

    const discountValue = Number(data.discountValue);
    if (!Number.isFinite(discountValue) || discountValue <= 0) {
      throw new BadRequestException('discountValue must be greater than 0');
    }
    if (discountType === 'PERCENTAGE' && discountValue > 100) {
      throw new BadRequestException(
        'PERCENTAGE discountValue cannot exceed 100',
      );
    }

    const maxUses = Number(data.maxUses);
    if (!Number.isInteger(maxUses) || maxUses < 1) {
      throw new BadRequestException('maxUses must be a positive integer');
    }

    if (!data.expiryDate) {
      throw new BadRequestException('expiryDate is required');
    }
    const expiryDate = new Date(data.expiryDate);
    if (isNaN(expiryDate.getTime())) {
      throw new BadRequestException('Invalid expiryDate');
    }
    if (expiryDate.getTime() <= Date.now()) {
      throw new BadRequestException('expiryDate must be in the future');
    }

    const status = (data.status || 'ACTIVE').toUpperCase();
    if (!['ACTIVE', 'INACTIVE'].includes(status)) {
      throw new BadRequestException('status must be ACTIVE or INACTIVE');
    }

    try {
      return await this.prisma.promoCode.create({
        data: {
          code,
          discountType,
          discountValue: new Prisma.Decimal(discountValue.toFixed(2)),
          maxUses,
          expiryDate,
          status,
        },
      });
    } catch (error: any) {
      if (error.code === 'P2002') {
        throw new ConflictException('Promo code already exists');
      }
      throw error;
    }
  }

  private async getPromoOrThrow(id: string) {
    if (!UUID_REGEX.test(id)) {
      throw new NotFoundException('Promo code not found');
    }
    const promo = await this.prisma.promoCode.findUnique({ where: { id } });
    if (!promo) throw new NotFoundException('Promo code not found');
    return promo;
  }

  async adminUpdate(
    id: string,
    data: {
      code?: string;
      discountType?: string;
      discountValue?: number;
      maxUses?: number;
      expiryDate?: string | Date;
      status?: string;
    },
  ) {
    await this.getPromoOrThrow(id);

    const updateData: any = {};

    if (data.code !== undefined) {
      if (!String(data.code).trim()) {
        throw new BadRequestException('code cannot be empty');
      }
      updateData.code = String(data.code).trim().toUpperCase();
    }

    if (data.discountType !== undefined) {
      updateData.discountType = this.validateDiscountType(data.discountType);
    }

    if (data.discountValue !== undefined) {
      const v = Number(data.discountValue);
      if (!Number.isFinite(v) || v <= 0) {
        throw new BadRequestException('discountValue must be greater than 0');
      }
      updateData.discountValue = new Prisma.Decimal(v.toFixed(2));
    }

    if (data.maxUses !== undefined) {
      const m = Number(data.maxUses);
      if (!Number.isInteger(m) || m < 1) {
        throw new BadRequestException('maxUses must be a positive integer');
      }
      updateData.maxUses = m;
    }

    if (data.expiryDate !== undefined) {
      const d = new Date(data.expiryDate);
      if (isNaN(d.getTime())) {
        throw new BadRequestException('Invalid expiryDate');
      }
      updateData.expiryDate = d;
    }

    if (data.status !== undefined) {
      const s = String(data.status).toUpperCase();
      if (!['ACTIVE', 'INACTIVE'].includes(s)) {
        throw new BadRequestException('status must be ACTIVE or INACTIVE');
      }
      updateData.status = s;
    }

    try {
      return await this.prisma.promoCode.update({
        where: { id },
        data: updateData,
      });
    } catch (error: any) {
      if (error.code === 'P2002') {
        throw new ConflictException('Promo code already exists');
      }
      throw error;
    }
  }

  async adminDelete(id: string) {
    await this.getPromoOrThrow(id);
    await this.prisma.promoCode.delete({ where: { id } });
    return { message: 'Promo code deleted successfully' };
  }

  /**
   * يُستخدم داخل POST /orders (ضمن Transaction):
   * تحقق + increment usedCount بشكل atomic + حساب الخصم.
   */
  async applyPromoCode(
    tx: Prisma.TransactionClient,
    rawCode: string,
    subtotal: number,
  ): Promise<{
    code: string;
    discount: Prisma.Decimal;
    finalTotal: Prisma.Decimal;
  }> {
    const code = String(rawCode || '').trim().toUpperCase();
    if (!code) throw new BadRequestException('Promo code is empty');

    const updatedRows = await tx.$queryRaw<
      Array<{
        id: string;
        code: string;
        discountType: string;
        discountValue: Prisma.Decimal;
      }>
    >`
      UPDATE "PromoCode"
      SET "usedCount" = "usedCount" + 1,
          "updatedAt" = NOW()
      WHERE UPPER(code) = ${code}
        AND status = 'ACTIVE'
        AND "expiryDate" > NOW()
        AND "usedCount" < "maxUses"
      RETURNING id, code, "discountType", "discountValue";
    `;

    if (!updatedRows.length) {
      const existing = await tx.promoCode.findFirst({
        where: { code: { equals: code, mode: 'insensitive' } },
      });
      if (!existing) {
        throw new NotFoundException('Promo code not found');
      }
      if (existing.status !== 'ACTIVE') {
        throw new BadRequestException('Promo code is not active');
      }
      if (existing.expiryDate.getTime() <= Date.now()) {
        throw new BadRequestException('Promo code has expired');
      }
      if (existing.usedCount >= existing.maxUses) {
        throw new BadRequestException('Promo code usage limit reached');
      }
      throw new BadRequestException('Promo code cannot be applied');
    }

    const promo = updatedRows[0];
    const value = Number(promo.discountValue);
    const type = promo.discountType.toUpperCase();

    let discountNum =
      type === 'PERCENTAGE' ? (subtotal * value) / 100 : value;

    if (discountNum > subtotal) discountNum = subtotal;
    if (discountNum < 0) discountNum = 0;

    const finalTotalNum = Math.max(0, subtotal - discountNum);

    return {
      code: promo.code,
      discount: new Prisma.Decimal(discountNum.toFixed(2)),
      finalTotal: new Prisma.Decimal(finalTotalNum.toFixed(2)),
    };
  }
}
