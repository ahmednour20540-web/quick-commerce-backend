import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class StoresService {
  constructor(private readonly prisma: PrismaService) {}

  async findNearby(lat: number, lng: number, radiusInMeters: number = 15000) {
    const stores = await this.prisma.$queryRaw`
      SELECT id, name, address, description, "isActive", rating,
             ST_Distance(location::geography, ST_SetSRID(ST_MakePoint(${lng}::float, ${lat}::float), 4326)::geography) AS distance
      FROM "Store"
      WHERE "isActive" = true
        AND ST_DWithin(
          location::geography,
          ST_SetSRID(ST_MakePoint(${lng}::float, ${lat}::float), 4326)::geography,
          ${radiusInMeters}::float
        )
      ORDER BY distance ASC;
    `;
    return stores;
  }

  async findOne(id: string) {
    const store = await this.prisma.store.findUnique({
      where: { id },
      include: { products: { where: { isActive: true } }, scenarios: true },
    });
    if (!store) throw new NotFoundException(`Store with ID "${id}" not found`);
    return store;
  }
}
