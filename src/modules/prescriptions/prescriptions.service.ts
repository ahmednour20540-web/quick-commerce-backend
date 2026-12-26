import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { NotificationType, Prisma, PrescriptionStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { v2 as cloudinary } from 'cloudinary';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class PrescriptionsService {
  private readonly logger = new Logger(PrescriptionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
  ) {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
    });
  }

  private async getCustomerByUid(uid: string) {
    const user = await this.prisma.user.findUnique({
      where: { firebaseUid: uid },
      include: { customer: true },
    });
    if (!user?.customer) throw new ForbiddenException('Customer not found');
    return user.customer;
  }

  private async getCustomerWithUser(uid: string) {
    const user = await this.prisma.user.findUnique({
      where: { firebaseUid: uid },
      include: { customer: true },
    });
    if (!user?.customer) throw new ForbiddenException('Customer not found');
    return { user, customer: user.customer };
  }

  private async getPharmacyByUid(uid: string) {
    const user = await this.prisma.user.findUnique({
      where: { firebaseUid: uid },
      include: { merchant: true },
    });
    if (!user?.merchant) throw new ForbiddenException('Merchant not found');
    if (user.merchant.storeType !== 'pharmacy') {
      throw new ForbiddenException(
        'This endpoint is only available for pharmacy accounts',
      );
    }
    return user.merchant;
  }

  async uploadPrescriptionImage(file: any) {
    if (!file) throw new BadRequestException('No file provided');
    try {
      const result: any = await new Promise((resolve, reject) => {
        const uploadStream = cloudinary.uploader.upload_stream(
          { folder: 'prescriptions', resource_type: 'image' },
          (error, result) => (error ? reject(error) : resolve(result)),
        );
        uploadStream.end(file.buffer);
      });

      return {
        message: 'Image uploaded successfully',
        imageUrl: result.secure_url,
      };
    } catch (error: any) {
      this.logger.error(`Prescription upload failed: ${error.message}`);
      throw new BadRequestException('Failed to upload prescription image');
    }
  }

  async customerCreate(
    uid: string,
    data: { pharmacyId: string; imageUrl: string },
  ) {
    const customer = await this.getCustomerByUid(uid);

    if (!data?.pharmacyId) {
      throw new BadRequestException('pharmacyId is required');
    }
    if (!UUID_REGEX.test(data.pharmacyId)) {
      throw new BadRequestException('Invalid pharmacyId');
    }
    if (!data?.imageUrl) {
      throw new BadRequestException('imageUrl is required');
    }

    const pharmacy = await this.prisma.merchant.findUnique({
      where: { id: data.pharmacyId },
    });
    if (!pharmacy) throw new NotFoundException('Pharmacy not found');
    if (pharmacy.storeType !== 'pharmacy') {
      throw new BadRequestException('Selected store is not a pharmacy');
    }
    if (pharmacy.status !== 'APPROVED') {
      throw new BadRequestException('Pharmacy is not approved');
    }

    const prescription = await this.prisma.prescription.create({
      data: {
        customerId: customer.id,
        pharmacyId: pharmacy.id,
        imageUrl: data.imageUrl,
        status: 'NEW',
      },
      include: { items: true },
    });

    await this.notificationsService.notifyUser(
      pharmacy.userId,
      'New Prescription Request',
      `A new prescription #${prescription.id.slice(0, 8)} has been submitted`,
      NotificationType.PRESCRIPTION,
      { prescriptionId: prescription.id, event: 'PRESCRIPTION_NEW' },
    );

    return prescription;
  }

  async customerList(uid: string, status?: PrescriptionStatus) {
    const customer = await this.getCustomerByUid(uid);

    return this.prisma.prescription.findMany({
      where: {
        customerId: customer.id,
        ...(status ? { status } : {}),
      },
      include: {
        items: true,
        pharmacy: {
          select: { id: true, storeName: true, logoUrl: true, deliveryFee: true },
        },
        order: {
          select: {
            id: true,
            status: true,
            totalPrice: true,
            deliveryFee: true,
            amountToCollect: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  private async getPrescriptionOrThrow(id: string) {
    if (!UUID_REGEX.test(id)) {
      throw new NotFoundException('Prescription not found');
    }

    const prescription = await this.prisma.prescription.findUnique({
      where: { id },
      include: {
        items: true,
        pharmacy: {
          select: {
            id: true,
            userId: true,
            storeName: true,
            logoUrl: true,
            deliveryFee: true,
          },
        },
        customer: {
          select: { id: true, userId: true },
        },
        order: {
          select: {
            id: true,
            status: true,
            totalPrice: true,
            deliveryFee: true,
            amountToCollect: true,
          },
        },
      },
    });
    if (!prescription) throw new NotFoundException('Prescription not found');
    return prescription;
  }

  async customerGetOne(uid: string, id: string) {
    const customer = await this.getCustomerByUid(uid);
    const prescription = await this.getPrescriptionOrThrow(id);
    if (prescription.customerId !== customer.id) {
      throw new NotFoundException('Prescription not found');
    }
    return prescription;
  }

  async customerApprove(uid: string, id: string) {
    const { user, customer } = await this.getCustomerWithUser(uid);

    if (!UUID_REGEX.test(id)) {
      throw new NotFoundException('Prescription not found');
    }

    const prescription = await this.prisma.prescription.findUnique({
      where: { id },
      include: { items: true, pharmacy: true },
    });
    if (!prescription || prescription.customerId !== customer.id) {
      throw new NotFoundException('Prescription not found');
    }
    if (prescription.status !== 'QUOTE_SENT') {
      throw new BadRequestException(
        'Only prescriptions with a sent quote can be approved',
      );
    }
    if (!prescription.items.length) {
      throw new BadRequestException('Quote has no items');
    }

    const subtotal = prescription.items.reduce(
      (sum, item) => sum.add(item.price.mul(item.quantity)),
      new Prisma.Decimal(0),
    );
    const deliveryFee = prescription.pharmacy.deliveryFee;
    const amountToCollect = subtotal.add(deliveryFee);

    const result = await this.prisma.$transaction(async (tx) => {
      const order = await tx.order.create({
        data: {
          customerId: customer.id,
          merchantId: prescription.pharmacyId,
          totalPrice: subtotal,
          deliveryFee,
          amountToCollect,
          customerPhone: user.phone,
          paymentMethod: 'CASH',
          paymentStatus: 'PENDING',
          status: 'PENDING',
          captainPhase: 'SEARCHING',
          items: {
            create: prescription.items.map((item) => ({
              productId: null,
              quantity: item.quantity,
              unitPrice: item.price,
              totalPrice: item.price.mul(item.quantity),
            })),
          },
        },
      });

      const updated = await tx.prescription.update({
        where: { id },
        data: { status: 'CONVERTED_TO_ORDER', orderId: order.id },
        include: { items: true },
      });

      return { prescription: updated, order };
    });

    await this.notificationsService.notifyUser(
      prescription.pharmacy.userId,
      'Prescription Approved',
      `Customer approved prescription #${id.slice(0, 8)} — Order #${result.order.id.slice(0, 8)} created`,
      NotificationType.NEW_ORDER,
      { prescriptionId: id, orderId: result.order.id, event: 'PRESCRIPTION_CONVERTED' },
    );

    return result;
  }

  async customerReject(uid: string, id: string) {
    const customer = await this.getCustomerByUid(uid);
    const prescription = await this.getPrescriptionOrThrow(id);
    if (prescription.customerId !== customer.id) {
      throw new NotFoundException('Prescription not found');
    }
    if (!['NEW', 'QUOTE_SENT'].includes(prescription.status)) {
      throw new BadRequestException(
        'Prescription cannot be rejected at this stage',
      );
    }

    const updated = await this.prisma.prescription.update({
      where: { id },
      data: { status: 'REJECTED' },
    });

    await this.notificationsService.notifyUser(
      prescription.pharmacy.userId,
      'Prescription Rejected',
      `Customer rejected prescription #${id.slice(0, 8)}`,
      NotificationType.REJECTED,
      { prescriptionId: id, event: 'PRESCRIPTION_REJECTED' },
    );

    return updated;
  }

  async merchantList(uid: string, status?: PrescriptionStatus) {
    const pharmacy = await this.getPharmacyByUid(uid);

    return this.prisma.prescription.findMany({
      where: {
        pharmacyId: pharmacy.id,
        ...(status ? { status } : {}),
      },
      include: {
        items: true,
        customer: {
          select: {
            id: true,
            user: { select: { name: true, phone: true } },
          },
        },
        order: { select: { id: true, status: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async merchantGetOne(uid: string, id: string) {
    const pharmacy = await this.getPharmacyByUid(uid);
    const prescription = await this.getPrescriptionOrThrow(id);
    if (prescription.pharmacyId !== pharmacy.id) {
      throw new NotFoundException('Prescription not found');
    }
    return prescription;
  }

  async merchantQuote(
    uid: string,
    id: string,
    items: { medicineName: string; price: number; quantity: number }[],
  ) {
    const pharmacy = await this.getPharmacyByUid(uid);

    if (!UUID_REGEX.test(id)) {
      throw new NotFoundException('Prescription not found');
    }

    const prescription = await this.prisma.prescription.findUnique({
      where: { id },
      include: { customer: { select: { userId: true } } },
    });
    if (!prescription || prescription.pharmacyId !== pharmacy.id) {
      throw new NotFoundException('Prescription not found');
    }
    if (!['NEW', 'QUOTE_SENT'].includes(prescription.status)) {
      throw new BadRequestException(
        'Prescription cannot be quoted at this stage',
      );
    }
    if (!Array.isArray(items) || items.length === 0) {
      throw new BadRequestException('items array is required');
    }

    for (const item of items) {
      if (!item?.medicineName || !String(item.medicineName).trim()) {
        throw new BadRequestException('medicineName is required for each item');
      }
      if (!(Number(item.price) > 0)) {
        throw new BadRequestException('price must be greater than 0');
      }
      if (
        !Number.isInteger(Number(item.quantity)) ||
        Number(item.quantity) < 1
      ) {
        throw new BadRequestException('quantity must be a positive integer');
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.prescriptionItem.deleteMany({ where: { prescriptionId: id } });

      await tx.prescriptionItem.createMany({
        data: items.map((item) => ({
          prescriptionId: id,
          medicineName: String(item.medicineName).trim(),
          price: new Prisma.Decimal(Number(item.price).toFixed(2)),
          quantity: Number(item.quantity),
        })),
      });

      return tx.prescription.update({
        where: { id },
        data: { status: 'QUOTE_SENT' },
        include: { items: true },
      });
    });

    await this.notificationsService.notifyUser(
      prescription.customer.userId,
      'Prescription Quote Ready',
      `Pharmacy sent a quote for your prescription #${id.slice(0, 8)}`,
      NotificationType.PRESCRIPTION,
      { prescriptionId: id, event: 'QUOTE_SENT' },
    );

    return updated;
  }

  async merchantReject(uid: string, id: string) {
    const pharmacy = await this.getPharmacyByUid(uid);

    if (!UUID_REGEX.test(id)) {
      throw new NotFoundException('Prescription not found');
    }

    const prescription = await this.prisma.prescription.findUnique({
      where: { id },
      include: { customer: { select: { userId: true } } },
    });
    if (!prescription || prescription.pharmacyId !== pharmacy.id) {
      throw new NotFoundException('Prescription not found');
    }
    if (!['NEW', 'QUOTE_SENT'].includes(prescription.status)) {
      throw new BadRequestException(
        'Prescription cannot be rejected at this stage',
      );
    }

    const updated = await this.prisma.prescription.update({
      where: { id },
      data: { status: 'REJECTED' },
    });

    await this.notificationsService.notifyUser(
      prescription.customer.userId,
      'Prescription Rejected',
      `Pharmacy rejected your prescription #${id.slice(0, 8)}`,
      NotificationType.REJECTED,
      { prescriptionId: id, event: 'PRESCRIPTION_REJECTED' },
    );

    return updated;
  }
}
