import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class AddressesService {
  constructor(private readonly prisma: PrismaService) {}

  private async getCustomerByUid(uid: string) {
    const user = await this.prisma.user.findUnique({
      where: { firebaseUid: uid },
      include: { customer: true },
    });
    if (!user?.customer) throw new ForbiddenException('Customer not found');
    return user.customer;
  }

  private validateLatLng(lat: number, lng: number) {
    if (
      typeof lat !== 'number' ||
      Number.isNaN(lat) ||
      lat < -90 ||
      lat > 90
    ) {
      throw new BadRequestException('lat must be a number between -90 and 90');
    }
    if (
      typeof lng !== 'number' ||
      Number.isNaN(lng) ||
      lng < -180 ||
      lng > 180
    ) {
      throw new BadRequestException(
        'lng must be a number between -180 and 180',
      );
    }
  }

  async list(uid: string) {
    const customer = await this.getCustomerByUid(uid);

    return this.prisma.customerAddress.findMany({
      where: { customerId: customer.id },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
  }

  async create(
    uid: string,
    data: {
      label: string;
      details: string;
      lat: number;
      lng: number;
      isDefault?: boolean;
    },
  ) {
    const customer = await this.getCustomerByUid(uid);

    if (!data?.label || !String(data.label).trim()) {
      throw new BadRequestException('label is required');
    }
    if (!data?.details || !String(data.details).trim()) {
      throw new BadRequestException('details is required');
    }
    this.validateLatLng(Number(data.lat), Number(data.lng));

    const existingCount = await this.prisma.customerAddress.count({
      where: { customerId: customer.id },
    });

    const shouldBeDefault =
      existingCount === 0 ? true : Boolean(data.isDefault);

    return this.prisma.$transaction(async (tx) => {
      if (shouldBeDefault) {
        await tx.customerAddress.updateMany({
          where: { customerId: customer.id, isDefault: true },
          data: { isDefault: false },
        });
      }

      return tx.customerAddress.create({
        data: {
          customerId: customer.id,
          label: String(data.label).trim(),
          details: String(data.details).trim(),
          lat: Number(data.lat),
          lng: Number(data.lng),
          isDefault: shouldBeDefault,
        },
      });
    });
  }

  private async getOwnedAddress(uid: string, id: string) {
    const customer = await this.getCustomerByUid(uid);

    if (!UUID_REGEX.test(id)) {
      throw new NotFoundException('Address not found');
    }

    const address = await this.prisma.customerAddress.findUnique({
      where: { id },
    });
    if (!address || address.customerId !== customer.id) {
      throw new NotFoundException('Address not found');
    }
    return { customer, address };
  }

  async update(
    uid: string,
    id: string,
    data: {
      label?: string;
      details?: string;
      lat?: number;
      lng?: number;
    },
  ) {
    const { address } = await this.getOwnedAddress(uid, id);

    if (data.lat !== undefined || data.lng !== undefined) {
      this.validateLatLng(
        Number(data.lat ?? address.lat),
        Number(data.lng ?? address.lng),
      );
    }

    const updateData: any = {};
    if (data.label !== undefined) {
      if (!String(data.label).trim()) {
        throw new BadRequestException('label cannot be empty');
      }
      updateData.label = String(data.label).trim();
    }
    if (data.details !== undefined) {
      if (!String(data.details).trim()) {
        throw new BadRequestException('details cannot be empty');
      }
      updateData.details = String(data.details).trim();
    }
    if (data.lat !== undefined) updateData.lat = Number(data.lat);
    if (data.lng !== undefined) updateData.lng = Number(data.lng);

    return this.prisma.customerAddress.update({
      where: { id },
      data: updateData,
    });
  }

  async remove(uid: string, id: string) {
    const { customer, address } = await this.getOwnedAddress(uid, id);

    await this.prisma.customerAddress.delete({ where: { id } });

    if (address.isDefault) {
      const next = await this.prisma.customerAddress.findFirst({
        where: { customerId: customer.id },
        orderBy: { createdAt: 'desc' },
      });
      if (next) {
        await this.prisma.customerAddress.update({
          where: { id: next.id },
          data: { isDefault: true },
        });
      }
    }

    return { message: 'Address deleted successfully' };
  }

  async setDefault(uid: string, id: string) {
    const { customer } = await this.getOwnedAddress(uid, id);

    return this.prisma.$transaction(async (tx) => {
      await tx.customerAddress.updateMany({
        where: { customerId: customer.id, isDefault: true },
        data: { isDefault: false },
      });

      return tx.customerAddress.update({
        where: { id },
        data: { isDefault: true },
      });
    });
  }
}
