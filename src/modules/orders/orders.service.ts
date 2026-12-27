import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationType, OrderStatus, Prisma } from '@prisma/client';
import { PromoCodesService } from '../promo-codes/promo-codes.service';
import { ZonesService } from '../zones/zones.service';
import { NotificationsService } from '../notifications/notifications.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly promoCodesService: PromoCodesService,
    private readonly zonesService: ZonesService,
    private readonly notificationsService: NotificationsService,
  ) {}

  // ============================================
  // HELPERS
  // ============================================

  private generateOtp(): string {
    return Math.floor(1000 + Math.random() * 9000).toString();
  }

  private calculateDistanceKm(
    lat1: number,
    lng1: number,
    lat2: number,
    lng2: number,
  ): number {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLng = ((lng2 - lng1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLng / 2) *
        Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  private async getStoreCoords(
    merchantId: string,
  ): Promise<{ lat: number; lng: number } | null> {
    try {
      const rows = await this.prisma.$queryRaw<any[]>`
        SELECT ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng
        FROM "Merchant" WHERE id = ${merchantId} LIMIT 1;
      `;
      if (rows.length && rows[0].lat !== null && rows[0].lng !== null) {
        return { lat: Number(rows[0].lat), lng: Number(rows[0].lng) };
      }
    } catch (e: any) {
      this.logger.warn(`getStoreCoords failed: ${e.message}`);
    }
    return null;
  }

  private async getCustomerIdByUid(uid: string): Promise<string> {
    const user = await this.prisma.user.findUnique({
      where: { firebaseUid: uid },
      include: { customer: true },
    });
    if (!user?.customer) throw new ForbiddenException('Customer not found');
    return user.customer.id;
  }

  private async getMerchantIdByUid(uid: string): Promise<string> {
    const user = await this.prisma.user.findUnique({
      where: { firebaseUid: uid },
      include: { merchant: true },
    });
    if (!user?.merchant) throw new ForbiddenException('Merchant not found');
    return user.merchant.id;
  }

  private async getCaptainIdByUid(uid: string): Promise<string> {
    const user = await this.prisma.user.findUnique({
      where: { firebaseUid: uid },
      include: { captain: true },
    });
    if (!user?.captain) throw new ForbiddenException('Captain not found');
    if (user.isSuspended) {
      throw new ForbiddenException('Your account has been suspended');
    }
    return user.captain.id;
  }

  // ============================================
  // CUSTOMER
  // ============================================

  async create(uid: string, data: any) {
    const customerId = await this.getCustomerIdByUid(uid);

    const store = await this.prisma.merchant.findUnique({
      where: { id: data.storeId },
    });
    if (!store || store.status !== 'APPROVED' || !store.isOpen) {
      throw new BadRequestException('Store is not available');
    }

    if (!data.items?.length) {
      throw new BadRequestException('No items provided');
    }

    const productIds = data.items.map((i: any) => i.productId);
    const products = await this.prisma.storeProduct.findMany({
      where: { id: { in: productIds }, merchantId: data.storeId },
    });

    if (products.length !== data.items.length) {
      throw new BadRequestException('Some products not found in store');
    }

    let totalPrice = 0;
    const orderItemsData: any[] = [];
    for (const item of data.items) {
      const product = products.find((p) => p.id === item.productId);
      if (!product) throw new BadRequestException('Product not found');
      if (product.status !== 'APPROVED' || !product.isAvailable) {
        throw new BadRequestException(`Product ${product.name} is not available`);
      }
      if (product.stockQuantity < item.quantity) {
        throw new BadRequestException(`Insufficient stock for ${product.name}`);
      }

      const itemTotal = Number(product.price) * item.quantity;
      totalPrice += itemTotal;
      orderItemsData.push({
        productId: product.id,
        quantity: item.quantity,
        unitPrice: product.price,
        totalPrice: itemTotal,
      });
    }

    if (totalPrice < Number(store.minOrderAmount)) {
      throw new BadRequestException(
        `Minimum order amount is ${store.minOrderAmount}`,
      );
    }

    let deliveryFee = Number(store.deliveryFee);
    const zoneDeliveryPrice = await this.zonesService.findDeliveryPriceByPoint(
      data.lat ? Number(data.lat) : undefined,
      data.lng ? Number(data.lng) : undefined,
    );
    if (zoneDeliveryPrice !== null) {
      deliveryFee = Number(zoneDeliveryPrice);
    }

    const paymentMethod = data.paymentMethod || 'CASH';
    const estimatedDeliveryAt = new Date(
      Date.now() + (store.estimatedPrepTimeMinutes + 20) * 60000,
    );

    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
      include: { user: true },
    });

    const order = await this.prisma.$transaction(async (tx) => {
      let finalItemTotal = totalPrice;

      if (data.promoCode) {
        const promoResult = await this.promoCodesService.applyPromoCode(
          tx,
          data.promoCode,
          totalPrice,
        );
        finalItemTotal = Number(promoResult.finalTotal);
      }

      const amountToCollect =
        paymentMethod === 'CASH' ? finalItemTotal + deliveryFee : 0;

      const createdOrder = await tx.order.create({
        data: {
          customerId,
          merchantId: data.storeId,
          status: 'PENDING',
          captainPhase: 'SEARCHING',
          totalPrice: new Prisma.Decimal(finalItemTotal.toFixed(2)),
          deliveryFee,
          paymentMethod,
          paymentStatus: 'PENDING',
          isPaid: false,
          amountToCollect: new Prisma.Decimal(amountToCollect.toFixed(2)),
          customerPhone: data.customerPhone || customer?.user.phone || '',
          customerNotes: data.customerNotes,
          estimatedDeliveryAt,
          items: { create: orderItemsData },
        },
        include: { items: true, merchant: true },
      });

      if (data.lat && data.lng) {
        await tx.$executeRaw`
          UPDATE "Order"
          SET "customerLocation" = ST_SetSRID(ST_MakePoint(${data.lng}::float, ${data.lat}::float), 4326)
          WHERE id = ${createdOrder.id};
        `;
      }

      await tx.$executeRaw`
        UPDATE "Order"
        SET "storeLocation" = (SELECT location FROM "Merchant" WHERE id = ${data.storeId})
        WHERE id = ${createdOrder.id};
      `;

      return createdOrder;
    });

    await this.notificationsService.notifyUser(
      store.userId,
      'New Order Received',
      `You have a new order #${order.id.slice(0, 8)}`,
      NotificationType.NEW_ORDER,
      { orderId: order.id, event: 'ORDER_CREATED' },
    );

    return order;
  }

  async listByCustomer(uid: string) {
    const customerId = await this.getCustomerIdByUid(uid);
    return this.prisma.order.findMany({
      where: { customerId },
      include: {
        items: { include: { product: true } },
        merchant: { select: { id: true, storeName: true, logoUrl: true } },
        captain: {
          select: { id: true, user: { select: { name: true, phone: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getOne(
    uid: string,
    id: string,
    role: 'CUSTOMER' | 'MERCHANT' | 'CAPTAIN' | 'ADMIN',
  ) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        items: { include: { product: true } },
        merchant: { select: { id: true, storeName: true } },
        captain: {
          select: { id: true, user: { select: { name: true, phone: true } } },
        },
      },
    });
    if (!order) throw new NotFoundException('Order not found');

    if (role === 'CUSTOMER') {
      const customerId = await this.getCustomerIdByUid(uid);
      if (order.customerId !== customerId)
        throw new ForbiddenException('Access denied');
    } else if (role === 'MERCHANT') {
      const merchantId = await this.getMerchantIdByUid(uid);
      if (order.merchantId !== merchantId)
        throw new ForbiddenException('Access denied');
    } else if (role === 'CAPTAIN') {
      const captainId = await this.getCaptainIdByUid(uid);
      if (order.captainId !== captainId)
        throw new ForbiddenException('Access denied');
    }

    return order;
  }

  async cancel(uid: string, id: string) {
    const customerId = await this.getCustomerIdByUid(uid);
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: { merchant: { select: { userId: true } } },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (order.customerId !== customerId)
      throw new ForbiddenException('Access denied');

    if (!['PENDING', 'PREPARING'].includes(order.status)) {
      throw new BadRequestException('Cannot cancel order at this stage');
    }

    const updated = await this.prisma.order.update({
      where: { id },
      data: { status: 'CANCELLED' },
    });

    await this.notificationsService.notifyUser(
      order.merchant.userId,
      'Order Cancelled',
      `Order #${order.id.slice(0, 8)} has been cancelled by customer`,
      NotificationType.WARNING,
      { orderId: order.id, event: 'ORDER_CANCELLED' },
    );

    return updated;
  }

  // ============================================
  // MERCHANT
  // ============================================

  async merchantList(uid: string, status?: OrderStatus) {
    const merchantId = await this.getMerchantIdByUid(uid);
    const where: any = { merchantId };
    if (status) where.status = status;

    return this.prisma.order.findMany({
      where,
      include: {
        items: { include: { product: true } },
        customer: {
          select: { id: true, user: { select: { name: true, phone: true } } },
        },
        captain: {
          select: { id: true, user: { select: { name: true, phone: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async merchantGetOne(uid: string, id: string) {
    const merchantId = await this.getMerchantIdByUid(uid);
    const order = await this.prisma.order.findFirst({
      where: { id, merchantId },
      include: {
        items: { include: { product: true } },
        customer: {
          select: { id: true, user: { select: { name: true, phone: true } } },
        },
        captain: {
          select: { id: true, user: { select: { name: true, phone: true } } },
        },
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    return order;
  }

  async merchantAccept(uid: string, id: string) {
    const merchantId = await this.getMerchantIdByUid(uid);
    const order = await this.prisma.order.findFirst({
      where: { id, merchantId },
      include: { customer: { select: { userId: true } } },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (order.status !== 'PENDING') {
      throw new BadRequestException('Order is not pending');
    }

    const updated = await this.prisma.order.update({
      where: { id },
      data: { status: 'PREPARING' },
    });

    await this.notificationsService.notifyUser(
      order.customer.userId,
      'Order Accepted',
      `Your order #${order.id.slice(0, 8)} is now being prepared`,
      NotificationType.NEW_ORDER,
      { orderId: order.id, status: 'PREPARING' },
    );

    return updated;
  }

  async merchantReject(uid: string, id: string, reason: string) {
    const merchantId = await this.getMerchantIdByUid(uid);
    const order = await this.prisma.order.findFirst({
      where: { id, merchantId },
      include: { customer: { select: { userId: true } } },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (!['PENDING', 'PREPARING'].includes(order.status)) {
      throw new BadRequestException('Cannot reject order at this stage');
    }

    const updated = await this.prisma.order.update({
      where: { id },
      data: { status: 'REJECTED' },
    });

    await this.notificationsService.notifyUser(
      order.customer.userId,
      'Order Rejected',
      `Your order #${order.id.slice(0, 8)} was rejected${reason ? `: ${reason}` : ''}`,
      NotificationType.REJECTED,
      { orderId: order.id, status: 'REJECTED' },
    );

    return updated;
  }

  async merchantReady(uid: string, id: string) {
    const merchantId = await this.getMerchantIdByUid(uid);
    const order = await this.prisma.order.findFirst({
      where: { id, merchantId },
      include: {
        customer: { select: { userId: true } },
        merchant: { select: { storeName: true } },
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (order.status !== 'PREPARING') {
      throw new BadRequestException('Order must be PREPARING');
    }

    const otp = this.generateOtp();

    const updated = await this.prisma.order.update({
      where: { id },
      data: { status: 'READY', deliveryOtp: otp },
    });

    await this.notificationsService.notifyUser(
      order.customer.userId,
      'Order Ready',
      `Your order #${order.id.slice(0, 8)} is ready and waiting for a captain`,
      NotificationType.NEW_ORDER,
      { orderId: order.id, status: 'READY' },
    );

    // Notify ONLINE active Captains with enriched payload
    const onlineCaptains = await this.prisma.captain.findMany({
      where: {
        onlineStatus: 'ONLINE',
        status: 'ACTIVE',
        user: { isSuspended: false },
      },
      select: {
        userId: true,
        currentLat: true,
        currentLng: true,
      },
    });

    if (onlineCaptains.length > 0) {
      const storeName = order.merchant?.storeName || '';
      const deliveryFeeStr = String(order.deliveryFee);
      const storeCoords = await this.getStoreCoords(merchantId);

      await Promise.allSettled(
        onlineCaptains.map((cap) => {
          let distanceStr = '0';
          if (
            storeCoords &&
            cap.currentLat !== null &&
            cap.currentLng !== null
          ) {
            const distKm = this.calculateDistanceKm(
              Number(cap.currentLat),
              Number(cap.currentLng),
              storeCoords.lat,
              storeCoords.lng,
            );
            distanceStr = distKm.toFixed(1);
          }

          return this.notificationsService.notifyUser(
            cap.userId,
            'New Order Available',
            `New order #${order.id.slice(0, 8)} from ${storeName} is available for pickup`,
            NotificationType.NEW_ORDER,
            {
              orderId: order.id,
              storeName,
              distance: distanceStr,
              deliveryFee: deliveryFeeStr,
              status: 'READY',
              event: 'NEW_ORDER_AVAILABLE',
            },
          );
        }),
      );
    }

    return updated;
  }

  async merchantConfirmHandover(uid: string, id: string, otp: string) {
    const merchantId = await this.getMerchantIdByUid(uid);
    const order = await this.prisma.order.findFirst({
      where: { id, merchantId },
      include: { customer: { select: { userId: true } } },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (order.status !== 'ASSIGNED') {
      throw new BadRequestException(
        'Order must be ASSIGNED (captain accepted) for handover',
      );
    }
    if (!order.captainId) {
      throw new BadRequestException('No captain assigned');
    }
    if (order.deliveryOtp !== otp) {
      throw new BadRequestException('Invalid OTP');
    }

    const updated = await this.prisma.order.update({
      where: { id },
      data: {
        status: 'PICKED_UP',
        isPickedUpFromStore: true,
        captainPhase: 'HANDED_OVER',
      },
    });

    await this.notificationsService.notifyUser(
      order.customer.userId,
      'Order Picked Up',
      `Your order #${order.id.slice(0, 8)} has been picked up by the captain`,
      NotificationType.NEW_ORDER,
      { orderId: order.id, status: 'PICKED_UP' },
    );

    return updated;
  }

  // ============================================
  // CAPTAIN
  // ============================================

  async captainAvailableOrders(
    page: number = 1,
    limit: number = 10,
    lat?: number,
    lng?: number,
  ) {
    const skip = (page - 1) * limit;
    const where: any = { status: 'READY', captainId: null };

    const [items, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        include: {
          merchant: {
            select: {
              id: true,
              storeName: true,
              address: true,
              logoUrl: true,
            },
          },
          items: { include: { product: true } },
        },
        orderBy: { createdAt: 'asc' },
        skip,
        take: limit,
      }),
      this.prisma.order.count({ where }),
    ]);

    if (items.length > 0 && lat !== undefined && lng !== undefined) {
      const orderIds = items.map((i) => i.id);
      const distances = await this.prisma.$queryRaw<any[]>`
        SELECT
          o.id,
          CASE
            WHEN m.location IS NOT NULL THEN
              ST_Distance(
                m.location::geography,
                ST_SetSRID(ST_MakePoint(${lng}::float, ${lat}::float), 4326)::geography
              ) / 1000.0
            ELSE NULL
          END AS "distanceToStore",
          CASE
            WHEN o."storeLocation" IS NOT NULL AND o."customerLocation" IS NOT NULL THEN
              ST_Distance(
                o."storeLocation"::geography,
                o."customerLocation"::geography
              ) / 1000.0
            ELSE NULL
          END AS "distanceToCustomer",
          CASE WHEN o."storeLocation" IS NOT NULL THEN ST_Y(o."storeLocation"::geometry) ELSE NULL END AS "storeLat",
          CASE WHEN o."storeLocation" IS NOT NULL THEN ST_X(o."storeLocation"::geometry) ELSE NULL END AS "storeLng",
          CASE WHEN o."customerLocation" IS NOT NULL THEN ST_Y(o."customerLocation"::geometry) ELSE NULL END AS "customerLat",
          CASE WHEN o."customerLocation" IS NOT NULL THEN ST_X(o."customerLocation"::geometry) ELSE NULL END AS "customerLng"
        FROM "Order" o
        INNER JOIN "Merchant" m ON m.id = o."merchantId"
        WHERE o.id = ANY(${orderIds}::text[])
      `;

      const distMap = new Map(distances.map((d) => [d.id, d]));
      return {
        items: items.map((i) => {
          const d = distMap.get(i.id) || {};
          return {
            ...i,
            distanceToStore: d.distanceToStore ?? null,
            distanceToCustomer: d.distanceToCustomer ?? null,
            storeLat: d.storeLat ?? null,
            storeLng: d.storeLng ?? null,
            customerLat: d.customerLat ?? null,
            customerLng: d.customerLng ?? null,
          };
        }),
        total,
        page,
        limit,
      };
    }

    return {
      items: items.map((i) => ({
        ...i,
        distanceToStore: null,
        distanceToCustomer: null,
        storeLat: null,
        storeLng: null,
        customerLat: null,
        customerLng: null,
      })),
      total,
      page,
      limit,
    };
  }

  async captainAccept(uid: string, id: string) {
    const captainId = await this.getCaptainIdByUid(uid);

    if (!id || !UUID_REGEX.test(id)) {
      throw new ConflictException({
        statusCode: 409,
        code: 'ORDER_NOT_AVAILABLE',
        message: 'Invalid order id',
      });
    }

    const activeOrderCount = await this.prisma.order.count({
      where: {
        captainId,
        status: { in: ['ASSIGNED', 'PICKED_UP', 'ON_THE_WAY'] },
      },
    });
    if (activeOrderCount > 0) {
      throw new ConflictException({
        statusCode: 409,
        code: 'CAPTAIN_HAS_ACTIVE_ORDER',
        message: 'Captain already has an active order. Complete it first.',
      });
    }

    const affected = await this.prisma.$executeRaw`
      UPDATE "Order"
      SET "captainId" = ${captainId},
          status = 'ASSIGNED',
          "captainPhase" = 'ASSIGNED',
          "updatedAt" = NOW()
      WHERE id = ${id}
        AND "captainId" IS NULL
        AND status = 'READY';
    `;

    if (affected === 0) {
      const existingOrder = await this.prisma.order.findUnique({
        where: { id },
        select: { id: true, captainId: true, status: true },
      });

      if (!existingOrder) {
        throw new ConflictException({
          statusCode: 409,
          code: 'ORDER_NOT_AVAILABLE',
          message: 'Order not found or no longer available',
        });
      }

      if (existingOrder.captainId) {
        throw new ConflictException({
          statusCode: 409,
          code: 'ORDER_ALREADY_TAKEN',
          message: 'Order already accepted by another captain',
        });
      }

      throw new ConflictException({
        statusCode: 409,
        code: 'ORDER_NOT_AVAILABLE',
        message: `Order is not available (current status: ${existingOrder.status})`,
      });
    }

    await this.prisma.captain.update({
      where: { id: captainId },
      data: { onlineStatus: 'BUSY' },
    });

    const updated = await this.prisma.order.findUnique({
      where: { id },
      include: {
        customer: { select: { userId: true } },
        merchant: { select: { userId: true } },
      },
    });

    if (updated) {
      await this.notificationsService.notifyUser(
        updated.customer.userId,
        'Captain Assigned',
        `A captain has accepted your order #${updated.id.slice(0, 8)}`,
        NotificationType.NEW_ORDER,
        { orderId: updated.id, status: 'ASSIGNED' },
      );
      await this.notificationsService.notifyUser(
        updated.merchant.userId,
        'Captain Assigned',
        `Captain is on the way to pick up order #${updated.id.slice(0, 8)}`,
        NotificationType.NEW_ORDER,
        { orderId: updated.id, status: 'ASSIGNED' },
      );
    }

    return updated;
  }

  async captainStartDelivery(uid: string, id: string) {
    const captainId = await this.getCaptainIdByUid(uid);
    const order = await this.prisma.order.findFirst({
      where: { id, captainId },
      include: { customer: { select: { userId: true } } },
    });
    if (!order) throw new NotFoundException('Order not found');

    if (order.status !== 'PICKED_UP') {
      throw new BadRequestException(
        'Order must be PICKED_UP before starting delivery',
      );
    }

    const updated = await this.prisma.order.update({
      where: { id },
      data: {
        status: 'ON_THE_WAY',
        captainPhase: 'ON_THE_WAY',
      },
    });

    await this.notificationsService.notifyUser(
      order.customer.userId,
      'Order On The Way',
      `Your order #${order.id.slice(0, 8)} is on the way`,
      NotificationType.NEW_ORDER,
      { orderId: order.id, status: 'ON_THE_WAY' },
    );

    return updated;
  }

  async captainDeliver(uid: string, id: string, otp: string) {
    const captainId = await this.getCaptainIdByUid(uid);
    const order = await this.prisma.order.findFirst({
      where: { id, captainId },
    });
    if (!order) throw new NotFoundException('Order not found');

    if (order.status !== 'ON_THE_WAY') {
      throw new BadRequestException('Order must be ON_THE_WAY to deliver');
    }
    if (order.deliveryOtp !== otp) {
      throw new BadRequestException('Invalid OTP');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.order.update({
        where: { id },
        data: {
          status: 'DELIVERED',
          captainPhase: 'COMPLETED',
          deliveredAt: new Date(),
          paymentStatus:
            order.paymentMethod === 'CASH' ? 'PAID' : order.paymentStatus,
          isPaid: true,
        },
      });

      const items = await tx.orderItem.findMany({ where: { orderId: id } });
      for (const item of items) {
        if (!item.productId) continue;
        await tx.storeProduct.update({
          where: { id: item.productId },
          data: {
            salesCount: { increment: item.quantity },
            totalEarnings: { increment: item.totalPrice },
            stockQuantity: { decrement: item.quantity },
          },
        });
      }

      const currentCaptain = await tx.captain.findUnique({
        where: { id: captainId },
      });

      const captainUpdate: any = {
        totalEarnings: { increment: order.deliveryFee },
      };
      if (order.paymentMethod === 'CASH') {
        captainUpdate.currentCashInHand = {
          increment: order.amountToCollect,
        };
      }
      if (currentCaptain?.onlineStatus === 'BUSY') {
        captainUpdate.onlineStatus = 'ONLINE';
      }

      await tx.captain.update({
        where: { id: captainId },
        data: captainUpdate,
      });

      await tx.transaction.create({
        data: {
          accountId: captainId,
          accountType: 'CAPTAIN',
          amount: order.deliveryFee,
          type: 'ORDER_EARNING',
          status: 'COMPLETED',
          orderId: order.id,
          description: `Captain earning from order #${order.id}`,
        },
      });

      if (order.paymentMethod === 'CASH') {
        await tx.transaction.create({
          data: {
            accountId: captainId,
            accountType: 'CAPTAIN',
            amount: order.amountToCollect,
            type: 'CASH_COLLECTED',
            status: 'COMPLETED',
            orderId: order.id,
            description: `Captain cash collected from order #${order.id} (CASH)`,
          },
        });
      }

      await tx.transaction.create({
        data: {
          accountId: order.merchantId,
          accountType: 'MERCHANT',
          amount: order.totalPrice,
          type: 'ORDER_EARNING',
          status: 'COMPLETED',
          orderId: order.id,
          description: `Merchant earning from order #${order.id}`,
        },
      });

      const merchant = await tx.merchant.findUnique({
        where: { id: order.merchantId },
        select: { commissionRate: true },
      });
      const defaultRate = merchant?.commissionRate ?? 10;
      let totalCommission = 0;

      for (const item of items) {
        let rate = defaultRate;
        if (item.productId) {
          const product = await tx.storeProduct.findUnique({
            where: { id: item.productId },
            select: { subCategoryId: true },
          });
          if (product?.subCategoryId) {
            const catComm = await tx.categoryCommission.findUnique({
              where: {
                merchantId_subCategoryId: {
                  merchantId: order.merchantId,
                  subCategoryId: product.subCategoryId,
                },
              },
            });
            if (catComm) {
              rate = catComm.percentage;
            }
          }
        }
        totalCommission += (Number(item.totalPrice) * rate) / 100;
      }

      if (totalCommission > 0) {
        await tx.transaction.create({
          data: {
            accountId: order.merchantId,
            accountType: 'MERCHANT',
            amount: new Prisma.Decimal(totalCommission.toFixed(2)),
            type: 'COMMISSION',
            status: 'COMPLETED',
            orderId: order.id,
            description: `Platform commission for order #${order.id}`,
          },
        });
      }

      return updated;
    });

    const notifyData = await this.prisma.order.findUnique({
      where: { id },
      include: {
        customer: { select: { userId: true } },
        merchant: { select: { userId: true } },
      },
    });

    if (notifyData) {
      await this.notificationsService.notifyUser(
        notifyData.customer.userId,
        'Order Delivered',
        `Your order #${id.slice(0, 8)} has been delivered. Enjoy!`,
        NotificationType.DELIVERED,
        { orderId: id, status: 'DELIVERED' },
      );
      await this.notificationsService.notifyUser(
        notifyData.merchant.userId,
        'Order Delivered',
        `Order #${id.slice(0, 8)} has been delivered successfully`,
        NotificationType.DELIVERED,
        { orderId: id, status: 'DELIVERED' },
      );
    }

    return result;
  }

  // ============================================
  // ADMIN
  // ============================================

  async adminLiveOrders() {
    return this.prisma.order.findMany({
      where: {
        status: {
          in: [
            'PENDING',
            'PREPARING',
            'READY',
            'ASSIGNED',
            'PICKED_UP',
            'ON_THE_WAY',
          ],
        },
      },
      include: {
        items: { include: { product: true } },
        merchant: { select: { id: true, storeName: true } },
        captain: {
          select: { id: true, user: { select: { name: true, phone: true } } },
        },
        customer: {
          select: { id: true, user: { select: { name: true, phone: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async adminList(
    status?: OrderStatus,
    merchantId?: string,
    captainId?: string,
  ) {
    const where: any = {};
    if (status) where.status = status;
    if (merchantId) where.merchantId = merchantId;
    if (captainId) where.captainId = captainId;

    return this.prisma.order.findMany({
      where,
      include: {
        items: { include: { product: true } },
        merchant: { select: { id: true, storeName: true } },
        captain: {
          select: { id: true, user: { select: { name: true, phone: true } } },
        },
        customer: {
          select: { id: true, user: { select: { name: true, phone: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async adminGetOne(id: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        items: { include: { product: true } },
        merchant: true,
        captain: { include: { user: true } },
        customer: { include: { user: true } },
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    return order;
  }

  async adminAssignCaptain(id: string, captainId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        customer: { select: { userId: true } },
        merchant: { select: { storeName: true } },
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (order.captainId) {
      throw new ConflictException('Order already has a captain');
    }

    const captain = await this.prisma.captain.findUnique({
      where: { id: captainId },
      include: { user: true },
    });
    if (!captain) throw new NotFoundException('Captain not found');
    if (captain.user.isSuspended || captain.status === 'SUSPENDED') {
      throw new BadRequestException('Cannot assign a suspended captain');
    }

    await this.prisma.captain.update({
      where: { id: captainId },
      data: { onlineStatus: 'BUSY' },
    });

    const updated = await this.prisma.order.update({
      where: { id },
      data: {
        captainId,
        status: 'ASSIGNED',
        captainPhase: 'ASSIGNED',
      },
    });

    const storeName = order.merchant?.storeName || '';
    let distanceStr = '0';
    if (captain.currentLat !== null && captain.currentLng !== null) {
      const storeCoords = await this.getStoreCoords(order.merchantId);
      if (storeCoords) {
        const distKm = this.calculateDistanceKm(
          Number(captain.currentLat),
          Number(captain.currentLng),
          storeCoords.lat,
          storeCoords.lng,
        );
        distanceStr = distKm.toFixed(1);
      }
    }

    await this.notificationsService.notifyUser(
      captain.userId,
      'New Order Assignment',
      `You have been assigned to order #${id.slice(0, 8)} from ${storeName}`,
      NotificationType.NEW_ORDER,
      {
        orderId: id,
        storeName,
        distance: distanceStr,
        deliveryFee: String(order.deliveryFee),
        status: 'ASSIGNED',
        event: 'ORDER_ASSIGNED',
      },
    );

    await this.notificationsService.notifyUser(
      order.customer.userId,
      'Captain Assigned',
      `A captain has been assigned to your order #${id.slice(0, 8)}`,
      NotificationType.NEW_ORDER,
      { orderId: id, status: 'ASSIGNED' },
    );

    return updated;
  }

  async adminUpdateStatus(id: string, status: OrderStatus) {
    await this.adminGetOne(id);
    return this.prisma.order.update({
      where: { id },
      data: { status },
    });
  }
}
