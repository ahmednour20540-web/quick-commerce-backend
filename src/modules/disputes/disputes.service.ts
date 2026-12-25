import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class DisputesService {
  constructor(private readonly prisma: PrismaService) {}

  private async getUserByUid(uid: string) {
    const user = await this.prisma.user.findUnique({
      where: { firebaseUid: uid },
      include: { customer: true, captain: true },
    });
    if (!user) throw new ForbiddenException('User not found');
    return user;
  }

  async create(
    uid: string,
    data: { orderId: string; issueDescription: string },
  ) {
    const user = await this.getUserByUid(uid);

    if (!data?.orderId || !UUID_REGEX.test(data.orderId)) {
      throw new BadRequestException('Valid orderId is required');
    }
    if (!data?.issueDescription || !String(data.issueDescription).trim()) {
      throw new BadRequestException('issueDescription is required');
    }

    const order = await this.prisma.order.findUnique({
      where: { id: data.orderId },
    });
    if (!order) throw new NotFoundException('Order not found');

    let customerId: string;

    if (user.role === 'CUSTOMER') {
      if (!user.customer) throw new ForbiddenException('Customer not found');
      if (order.customerId !== user.customer.id) {
        throw new ForbiddenException('Access denied');
      }
      customerId = user.customer.id;
    } else if (user.role === 'CAPTAIN') {
      if (!user.captain) throw new ForbiddenException('Captain not found');
      if (order.captainId !== user.captain.id) {
        throw new ForbiddenException('Access denied');
      }
      customerId = order.customerId;
    } else {
      throw new ForbiddenException('Only customer or captain can create a dispute');
    }

    const existingOpen = await this.prisma.dispute.findFirst({
      where: { orderId: order.id, status: 'OPEN' },
    });
    if (existingOpen) {
      throw new ConflictException('An open dispute already exists for this order');
    }

    return this.prisma.dispute.create({
      data: {
        orderId: order.id,
        customerId,
        issueDescription: String(data.issueDescription).trim(),
        status: 'OPEN',
      },
    });
  }

  async listByUser(uid: string) {
    const user = await this.getUserByUid(uid);

    if (user.role === 'CUSTOMER' && user.customer) {
      return this.prisma.dispute.findMany({
        where: { customerId: user.customer.id },
        include: { order: { select: { id: true, status: true, totalPrice: true } } },
        orderBy: { createdAt: 'desc' },
      });
    }

    if (user.role === 'CAPTAIN' && user.captain) {
      return this.prisma.dispute.findMany({
        where: { order: { captainId: user.captain.id } },
        include: { order: { select: { id: true, status: true, totalPrice: true } } },
        orderBy: { createdAt: 'desc' },
      });
    }

    throw new ForbiddenException('Access denied');
  }

  async adminList(status?: string) {
    const where: any = {};
    if (status) where.status = status.toUpperCase();

    return this.prisma.dispute.findMany({
      where,
      include: {
        order: { select: { id: true, status: true, totalPrice: true, merchantId: true, captainId: true } },
        customer: { select: { id: true, user: { select: { name: true, phone: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  private async getDisputeOrThrow(id: string) {
    if (!UUID_REGEX.test(id)) {
      throw new NotFoundException('Dispute not found');
    }
    const dispute = await this.prisma.dispute.findUnique({
      where: { id },
      include: {
        order: { select: { id: true, status: true, totalPrice: true, paymentStatus: true } },
        customer: { select: { id: true, user: { select: { name: true, phone: true } } } },
      },
    });
    if (!dispute) throw new NotFoundException('Dispute not found');
    return dispute;
  }

  async adminGetOne(id: string) {
    return this.getDisputeOrThrow(id);
  }

  async adminReply(id: string, reply: string) {
    await this.getDisputeOrThrow(id);
    if (!reply || !String(reply).trim()) {
      throw new BadRequestException('adminReply is required');
    }

    return this.prisma.dispute.update({
      where: { id },
      data: { adminReply: String(reply).trim() },
    });
  }

  async adminRefund(id: string, rawAmount: number, reply?: string) {
    const dispute = await this.getDisputeOrThrow(id);

    if (dispute.status === 'RESOLVED' || dispute.refundAmount !== null) {
      throw new BadRequestException('Dispute is already resolved/refunded');
    }

    const amountNum = Number(rawAmount);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      throw new BadRequestException('refundAmount must be greater than 0');
    }

    const amount = new Prisma.Decimal(amountNum.toFixed(2));

    return this.prisma.$transaction(async (tx) => {
      const updatedDispute = await tx.dispute.update({
        where: { id },
        data: {
          status: 'RESOLVED',
          refundAmount: amount,
          ...(reply ? { adminReply: String(reply).trim() } : {}),
        },
      });

      await tx.transaction.create({
        data: {
          accountId: dispute.customerId,
          accountType: 'CUSTOMER',
          amount,
          type: 'REFUND',
          status: 'COMPLETED',
          orderId: dispute.orderId,
          description: `Refund for dispute #${dispute.id} on order #${dispute.orderId}`,
        },
      });

      const customer = await tx.customer.findUnique({
        where: { id: dispute.customerId },
      });

      const newBalance = new Prisma.Decimal(customer?.walletBalance ?? 0).add(amount);

      await tx.customer.update({
        where: { id: dispute.customerId },
        data: { walletBalance: newBalance },
      });

      await tx.customerWallet.upsert({
        where: { customerId: dispute.customerId },
        update: { balance: { increment: amount } },
        create: { customerId: dispute.customerId, balance: newBalance },
      });

      await tx.order.update({
        where: { id: dispute.orderId },
        data: { paymentStatus: 'REFUNDED' },
      });

      return updatedDispute;
    });
  }
}
