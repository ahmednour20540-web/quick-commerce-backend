import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class PartnerRequestsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: {
    type: string;
    name: string;
    phone: string;
    businessName?: string;
    vehicleType?: string;
  }) {
    if (!data?.type || !String(data.type).trim()) {
      throw new BadRequestException('type is required');
    }
    if (!data?.name || !String(data.name).trim()) {
      throw new BadRequestException('name is required');
    }
    if (!data?.phone || !String(data.phone).trim()) {
      throw new BadRequestException('phone is required');
    }

    return this.prisma.partnerRequest.create({
      data: {
        type: String(data.type).trim().toUpperCase(),
        name: String(data.name).trim(),
        phone: String(data.phone).trim(),
        businessName: data.businessName?.trim() || null,
        vehicleType: data.vehicleType?.trim() || null,
        status: 'PENDING',
      },
    });
  }

  async adminList(status?: string) {
    const where: any = {};
    if (status) {
      const s = String(status).trim().toUpperCase();
      if (!['PENDING', 'APPROVED', 'REJECTED'].includes(s)) {
        throw new BadRequestException('Invalid status');
      }
      where.status = s;
    }

    return this.prisma.partnerRequest.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });
  }

  private async getOrThrow(id: string) {
    if (!UUID_REGEX.test(id)) {
      throw new NotFoundException('Partner request not found');
    }
    const req = await this.prisma.partnerRequest.findUnique({
      where: { id },
    });
    if (!req) throw new NotFoundException('Partner request not found');
    return req;
  }

  async adminGetOne(id: string) {
    return this.getOrThrow(id);
  }

  async adminUpdate(
    id: string,
    data: {
      status?: string;
      type?: string;
      name?: string;
      phone?: string;
      businessName?: string | null;
      vehicleType?: string | null;
    },
  ) {
    await this.getOrThrow(id);
    const updateData: any = {};

    if (data.status !== undefined) {
      const s = String(data.status).trim().toUpperCase();
      if (!['PENDING', 'APPROVED', 'REJECTED'].includes(s)) {
        throw new BadRequestException('status must be PENDING, APPROVED or REJECTED');
      }
      updateData.status = s;
    }

    if (data.type !== undefined) {
      if (!String(data.type).trim()) {
        throw new BadRequestException('type cannot be empty');
      }
      updateData.type = String(data.type).trim().toUpperCase();
    }

    if (data.name !== undefined) {
      if (!String(data.name).trim()) {
        throw new BadRequestException('name cannot be empty');
      }
      updateData.name = String(data.name).trim();
    }

    if (data.phone !== undefined) {
      if (!String(data.phone).trim()) {
        throw new BadRequestException('phone cannot be empty');
      }
      updateData.phone = String(data.phone).trim();
    }

    if (data.businessName !== undefined) {
      updateData.businessName =
        data.businessName === null || data.businessName === ''
          ? null
          : String(data.businessName).trim();
    }

    if (data.vehicleType !== undefined) {
      updateData.vehicleType =
        data.vehicleType === null || data.vehicleType === ''
          ? null
          : String(data.vehicleType).trim();
    }

    return this.prisma.partnerRequest.update({
      where: { id },
      data: updateData,
    });
  }
}
