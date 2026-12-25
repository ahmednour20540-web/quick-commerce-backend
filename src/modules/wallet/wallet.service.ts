import {
  Injectable,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { Prisma, TransactionType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class WalletService {
  constructor(private readonly prisma: PrismaService) {}

  private async getCustomerByUid(uid: string) {
    const user = await this.prisma.user.findUnique({
      where: { firebaseUid: uid },
      include: { customer: true },
    });
    if (!user?.customer) throw new ForbiddenException('Customer not found');
    return user.customer;
  }

  async getWallet(uid: string) {
    const customer = await this.getCustomerByUid(uid);

    const wallet = await this.prisma.customerWallet.upsert({
      where: { customerId: customer.id },
      update: {},
      create: {
        customerId: customer.id,
        balance: customer.walletBalance ?? new Prisma.Decimal(0),
      },
    });

    return {
      customerId: customer.id,
      balance: wallet.balance,
      updatedAt: wallet.updatedAt,
    };
  }

  async topup(uid: string, rawAmount: number) {
    const customer = await this.getCustomerByUid(uid);

    const amountNum = Number(rawAmount);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      throw new BadRequestException('amount must be a number greater than 0');
    }
    if (amountNum > 100000) {
      throw new BadRequestException('amount exceeds maximum topup limit');
    }

    const amount = new Prisma.Decimal(amountNum.toFixed(2));

    return this.prisma.$transaction(async (tx) => {
      const wallet = await tx.customerWallet.upsert({
        where: { customerId: customer.id },
        update: {},
        create: {
          customerId: customer.id,
          balance: customer.walletBalance ?? new Prisma.Decimal(0),
        },
      });

      // Placeholder gateway: create PENDING transaction then mark COMPLETED
      const pendingTx = await tx.transaction.create({
        data: {
          accountId: customer.id,
          accountType: 'CUSTOMER',
          amount,
          type: 'TOPUP',
          status: 'PENDING',
          description: 'Wallet topup (placeholder gateway)',
        },
      });

      const completedTx = await tx.transaction.update({
        where: { id: pendingTx.id },
        data: { status: 'COMPLETED' },
      });

      const newBalance = new Prisma.Decimal(wallet.balance).add(amount);

      const updatedWallet = await tx.customerWallet.update({
        where: { customerId: customer.id },
        data: { balance: newBalance },
      });

      await tx.customer.update({
        where: { id: customer.id },
        data: { walletBalance: newBalance },
      });

      return {
        message: 'Wallet topup completed (placeholder gateway)',
        balance: updatedWallet.balance,
        transaction: completedTx,
      };
    });
  }

  async listTransactions(
    uid: string,
    page = 1,
    limit = 20,
    type?: string,
  ) {
    const customer = await this.getCustomerByUid(uid);

    const where: Prisma.TransactionWhereInput = {
      accountId: customer.id,
      accountType: 'CUSTOMER',
    };

    if (type) {
      const upper = type.toUpperCase() as TransactionType;
      if (!Object.values(TransactionType).includes(upper)) {
        throw new BadRequestException('Invalid transaction type');
      }
      where.type = upper;
    }

    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      this.prisma.transaction.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.transaction.count({ where }),
    ]);

    return { items, total, page, limit };
  }
}
