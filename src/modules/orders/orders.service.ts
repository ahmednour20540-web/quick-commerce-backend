import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { OrderStatus } from '@prisma/client';

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(customerId: string, dto: CreateOrderDto) {
    // 1. نتأكد إن المتجر موجود
    const store = await this.prisma.store.findUnique({
      where: { id: dto.storeId },
    });
    if (!store) throw new NotFoundException('Store not found');

    // 2. نجيب المنتجات من الداتابيز عشان نعرف أسعارها الحقيقية
    const productIds = dto.items.map((item) => item.productId);
    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds }, storeId: dto.storeId },
    });

    if (products.length !== dto.items.length) {
      throw new BadRequestException('Some products are invalid or do not belong to this store');
    }

    // 3. نحسب إجمالي الفاتورة
    let totalAmount = 0;
    const orderItemsData = dto.items.map((item) => {
      const product = products.find((p) => p.id === item.productId);
      if (!product) throw new BadRequestException('Product not found');
      
      const itemTotal = Number(product.price) * item.quantity;
      totalAmount += itemTotal;

      return {
        productId: product.id,
        quantity: item.quantity,
        unitPrice: product.price,
        totalPrice: itemTotal,
      };
    });

    // 4. نحسب الـ ETA (مبدئياً 30 دقيقة من دلوقتي)
    const estimatedDeliveryAt = new Date(Date.now() + 30 * 60000);

    // 5. ننشئ الأوردر في الداتابيز (Transaction عشان لو حصل خطأ يتراجع)
    const order = await this.prisma.$transaction(async (tx) => {
      const newOrder = await tx.order.create({
        data: {
          customerId,
          storeId: dto.storeId,
          totalAmount,
          deliveryAddress: dto.deliveryAddress,
          estimatedDeliveryAt,
          status: OrderStatus.PENDING,
          items: {
            create: orderItemsData,
          },
        },
        include: { items: true },
      });

      return newOrder;
    });

    return order;
  }

  // جلب طلبات العميل
  async getCustomerOrders(customerId: string) {
    return this.prisma.order.findMany({
      where: { customerId },
      include: { items: { include: { product: true } }, store: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  // جلب أوردر واحد
  async findOne(id: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: { items: { include: { product: true } }, store: true, captain: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    return order;
  }
}
