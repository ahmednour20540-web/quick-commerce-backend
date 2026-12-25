import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class FinanceService {
  constructor(private readonly prisma: PrismaService) {}

  private async getAdminByUid(uid: string) {
    const user = await this.prisma.user.findUnique({
      where: { firebaseUid: uid },
      include: { admin: true },
    });
    if (!user?.admin) throw new ForbiddenException('Admin account not found');
    return user.admin;
  }

  private async logAudit(
    adminId: string | null,
    action: string,
    entityType: string,
    entityId: string | null,
    details?: any,
  ) {
    await this.prisma.auditLog.create({
      data: {
        adminId,
        action,
        entityType,
        entityId,
        details: details ?? undefined,
      },
    });
  }

  // ==================== COMMISSIONS ====================

  async getMerchantCommissions() {
    const merchants = await this.prisma.merchant.findMany({
      select: {
        id: true,
        storeName: true,
        commissionRate: true,
        status: true,
        categoryCommissions: {
          include: {
            subCategory: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { storeName: 'asc' },
    });
    return merchants;
  }

  async updateMerchantCommission(merchantId: string, rate: number) {
    if (!UUID_REGEX.test(merchantId)) {
      throw new NotFoundException('Merchant not found');
    }
    const r = Number(rate);
    if (!Number.isFinite(r) || r < 0 || r > 100) {
      throw new BadRequestException('commissionRate must be between 0 and 100');
    }
    const merchant = await this.prisma.merchant.findUnique({
      where: { id: merchantId },
    });
    if (!merchant) throw new NotFoundException('Merchant not found');

    return this.prisma.merchant.update({
      where: { id: merchantId },
      data: { commissionRate: r },
      select: { id: true, storeName: true, commissionRate: true },
    });
  }

  async getCategoryCommissions(merchantId?: string) {
    const where: any = {};
    if (merchantId) {
      if (!UUID_REGEX.test(merchantId)) {
        throw new BadRequestException('Invalid merchantId');
      }
      where.merchantId = merchantId;
    }
    return this.prisma.categoryCommission.findMany({
      where,
      include: {
        merchant: { select: { id: true, storeName: true } },
        subCategory: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async setCategoryCommission(
    merchantId: string,
    subCategoryId: string,
    percentage: number,
  ) {
    if (!UUID_REGEX.test(merchantId) || !UUID_REGEX.test(subCategoryId)) {
      throw new BadRequestException('Invalid merchantId or subCategoryId');
    }
    const p = Number(percentage);
    if (!Number.isFinite(p) || p < 0 || p > 100) {
      throw new BadRequestException('percentage must be between 0 and 100');
    }

    const [merchant, subCategory] = await Promise.all([
      this.prisma.merchant.findUnique({ where: { id: merchantId } }),
      this.prisma.subCategory.findUnique({ where: { id: subCategoryId } }),
    ]);
    if (!merchant) throw new NotFoundException('Merchant not found');
    if (!subCategory) throw new NotFoundException('SubCategory not found');

    return this.prisma.categoryCommission.upsert({
      where: {
        merchantId_subCategoryId: { merchantId, subCategoryId },
      },
      update: { percentage: p },
      create: { merchantId, subCategoryId, percentage: p },
    });
  }

  // ==================== PAYOUTS ====================

  async listPayouts(status?: string) {
    const where: any = {};
    if (status) where.status = status.toUpperCase();
    return this.prisma.payout.findMany({
      where,
      include: {
        merchant: { select: { id: true, storeName: true, commissionRate: true } },
        processedBy: {
          select: { id: true, user: { select: { name: true, email: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createPayout(
    adminUid: string,
    data: { merchantId: string; amount: number; notes?: string },
  ) {
    const admin = await this.getAdminByUid(adminUid);
    if (!data?.merchantId || !UUID_REGEX.test(data.merchantId)) {
      throw new BadRequestException('Valid merchantId is required');
    }
    const amountNum = Number(data.amount);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      throw new BadRequestException('amount must be greater than 0');
    }

    const merchant = await this.prisma.merchant.findUnique({
      where: { id: data.merchantId },
    });
    if (!merchant) throw new NotFoundException('Merchant not found');

    const payout = await this.prisma.payout.create({
      data: {
        merchantId: data.merchantId,
        amount: new Prisma.Decimal(amountNum.toFixed(2)),
        status: 'PENDING',
        notes: data.notes?.trim() || null,
      },
    });

    await this.logAudit(admin.id, 'CREATE_PAYOUT', 'Payout', payout.id, {
      merchantId: data.merchantId,
      amount: amountNum,
    });

    return payout;
  }

  async settlePayout(adminUid: string, id: string) {
    const admin = await this.getAdminByUid(adminUid);
    if (!UUID_REGEX.test(id)) throw new NotFoundException('Payout not found');

    const payout = await this.prisma.payout.findUnique({ where: { id } });
    if (!payout) throw new NotFoundException('Payout not found');
    if (payout.status === 'PAID') {
      throw new BadRequestException('Payout already settled');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.payout.update({
        where: { id },
        data: {
          status: 'PAID',
          processedByAdminId: admin.id,
        },
      });

      await tx.transaction.create({
        data: {
          accountId: payout.merchantId,
          accountType: 'MERCHANT',
          amount: payout.amount,
          type: 'WITHDRAWAL',
          status: 'COMPLETED',
          description: `Merchant payout settled #${payout.id}`,
        },
      });

      await tx.auditLog.create({
        data: {
          adminId: admin.id,
          action: 'SETTLE_PAYOUT',
          entityType: 'Payout',
          entityId: payout.id,
          details: {
            merchantId: payout.merchantId,
            amount: Number(payout.amount),
          },
        },
      });

      return updated;
    });
  }

  // ==================== CAPTAIN SETTLEMENTS ====================

  async captainsBalance() {
    const captains = await this.prisma.captain.findMany({
      where: {
        currentCashInHand: { gt: 0 },
      },
      select: {
        id: true,
        currentCashInHand: true,
        totalEarnings: true,
        status: true,
        onlineStatus: true,
        user: { select: { name: true, phone: true } },
      },
      orderBy: { currentCashInHand: 'desc' },
    });
    return captains;
  }

  async settleCaptain(
    adminUid: string,
    captainId: string,
    amountCollected: number,
    notes?: string,
  ) {
    const admin = await this.getAdminByUid(adminUid);
    if (!UUID_REGEX.test(captainId)) {
      throw new NotFoundException('Captain not found');
    }

    const captain = await this.prisma.captain.findUnique({
      where: { id: captainId },
    });
    if (!captain) throw new NotFoundException('Captain not found');

    const amountNum = Number(amountCollected);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      throw new BadRequestException(
        'amountCollected must be greater than 0',
      );
    }
    if (amountNum > Number(captain.currentCashInHand)) {
      throw new BadRequestException(
        'amountCollected exceeds captain current cash in hand',
      );
    }

    const amount = new Prisma.Decimal(amountNum.toFixed(2));

    return this.prisma.$transaction(async (tx) => {
      const settlement = await tx.settlement.create({
        data: {
          captainId,
          amountCollected: amount,
          notes: notes?.trim() || null,
          settledByAdminId: admin.id,
        },
      });

      const remaining = new Prisma.Decimal(
        captain.currentCashInHand,
      ).sub(amount);

      await tx.captain.update({
        where: { id: captainId },
        data: {
          currentCashInHand: remaining.gt(0) ? remaining : new Prisma.Decimal(0),
        },
      });

      await tx.transaction.create({
        data: {
          accountId: captainId,
          accountType: 'CAPTAIN',
          amount,
          type: 'SETTLEMENT',
          status: 'COMPLETED',
          description: `Captain settlement #${settlement.id}`,
        },
      });

      await tx.auditLog.create({
        data: {
          adminId: admin.id,
          action: 'SETTLE_CAPTAIN',
          entityType: 'Settlement',
          entityId: settlement.id,
          details: {
            captainId,
            amountCollected: amountNum,
          },
        },
      });

      return settlement;
    });
  }

  // ==================== REPORTS ====================

  async reportsOverview() {
    const [
      totalOrders,
      deliveredOrders,
      cancelledOrders,
      activeMerchants,
      totalMerchants,
      activeCaptains,
      totalCaptains,
      totalCustomers,
      revenueAgg,
      commissionAgg,
    ] = await Promise.all([
      this.prisma.order.count(),
      this.prisma.order.count({ where: { status: 'DELIVERED' } }),
      this.prisma.order.count({ where: { status: 'CANCELLED' } }),
      this.prisma.merchant.count({ where: { status: 'APPROVED' } }),
      this.prisma.merchant.count(),
      this.prisma.captain.count({ where: { status: 'ACTIVE' } }),
      this.prisma.captain.count(),
      this.prisma.customer.count(),
      this.prisma.order.aggregate({
        where: { status: 'DELIVERED' },
        _sum: { totalPrice: true, deliveryFee: true },
      }),
      this.prisma.transaction.aggregate({
        where: { type: 'COMMISSION', status: 'COMPLETED' },
        _sum: { amount: true },
      }),
    ]);

    return {
      orders: {
        total: totalOrders,
        delivered: deliveredOrders,
        cancelled: cancelledOrders,
      },
      merchants: {
        total: totalMerchants,
        approved: activeMerchants,
      },
      captains: {
        total: totalCaptains,
        active: activeCaptains,
      },
      customers: {
        total: totalCustomers,
      },
      revenue: {
        ordersTotal: revenueAgg._sum.totalPrice ?? new Prisma.Decimal(0),
        deliveryFeesTotal: revenueAgg._sum.deliveryFee ?? new Prisma.Decimal(0),
        commissionsTotal: commissionAgg._sum.amount ?? new Prisma.Decimal(0),
      },
    };
  }

  async topMerchants(limit = 10) {
    const take = Math.min(50, Math.max(1, Number(limit) || 10));
    const grouped = await this.prisma.order.groupBy({
      by: ['merchantId'],
      where: { status: 'DELIVERED' },
      _sum: { totalPrice: true },
      _count: { id: true },
      orderBy: { _sum: { totalPrice: 'desc' } },
      take,
    });

    const merchantIds = grouped.map((g) => g.merchantId);
    const merchants = await this.prisma.merchant.findMany({
      where: { id: { in: merchantIds } },
      select: { id: true, storeName: true, logoUrl: true, rating: true },
    });
    const map = new Map(merchants.map((m) => [m.id, m]));

    return grouped.map((g) => ({
      merchant: map.get(g.merchantId) || null,
      totalSales: g._sum.totalPrice ?? new Prisma.Decimal(0),
      deliveredOrders: g._count.id,
    }));
  }

  async topCaptains(limit = 10) {
    const take = Math.min(50, Math.max(1, Number(limit) || 10));
    const grouped = await this.prisma.order.groupBy({
      by: ['captainId'],
      where: { status: 'DELIVERED', captainId: { not: null } },
      _sum: { deliveryFee: true },
      _count: { id: true },
      orderBy: { _sum: { deliveryFee: 'desc' } },
      take,
    });

    const captainIds = grouped
      .map((g) => g.captainId)
      .filter((id): id is string => !!id);
    const captains = await this.prisma.captain.findMany({
      where: { id: { in: captainIds } },
      select: {
        id: true,
        rating: true,
        totalEarnings: true,
        user: { select: { name: true, phone: true } },
      },
    });
    const map = new Map(captains.map((c) => [c.id, c]));

    return grouped.map((g) => ({
      captain: g.captainId ? map.get(g.captainId) || null : null,
      totalDeliveryFees: g._sum.deliveryFee ?? new Prisma.Decimal(0),
      deliveredOrders: g._count.id,
    }));
  }
}
