import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type PolygonGeoJson = {
  type: 'Polygon';
  coordinates: number[][][];
};

@Injectable()
export class ZonesService {
  constructor(private readonly prisma: PrismaService) {}

  private validatePolygon(polygon: any): PolygonGeoJson {
    let parsed = polygon;
    if (typeof polygon === 'string') {
      try {
        parsed = JSON.parse(polygon);
      } catch {
        throw new BadRequestException('Invalid polygonLocation JSON');
      }
    }

    if (!parsed || typeof parsed !== 'object') {
      throw new BadRequestException('polygonLocation is required');
    }

    // Support raw coordinates array as ring: [[lng,lat],...]
    if (Array.isArray(parsed)) {
      parsed = {
        type: 'Polygon',
        coordinates: [parsed],
      };
    }

    if (parsed.type !== 'Polygon' || !Array.isArray(parsed.coordinates)) {
      throw new BadRequestException(
        'polygonLocation must be a GeoJSON Polygon or a coordinates array',
      );
    }

    const rings = parsed.coordinates;
    if (!rings.length || !Array.isArray(rings[0]) || rings[0].length < 3) {
      throw new BadRequestException(
        'Polygon must have a linear ring with at least 3 points',
      );
    }

    for (const ring of rings) {
      for (const point of ring) {
        if (
          !Array.isArray(point) ||
          point.length < 2 ||
          typeof point[0] !== 'number' ||
          typeof point[1] !== 'number'
        ) {
          throw new BadRequestException(
            'Each polygon point must be [lng, lat] numbers',
          );
        }
        if (point[0] < -180 || point[0] > 180 || point[1] < -90 || point[1] > 90) {
          throw new BadRequestException('Polygon coordinates out of range');
        }
      }
    }

    return parsed as PolygonGeoJson;
  }

  async adminList() {
    const rows = await this.prisma.$queryRaw<any[]>`
      SELECT
        id,
        name,
        "deliveryPrice",
        ST_AsGeoJSON("polygonLocation") AS polygon,
        "createdAt",
        "updatedAt"
      FROM "Zone"
      ORDER BY "createdAt" DESC;
    `;

    return rows.map((r) => ({
      ...r,
      polygonLocation: r.polygon ? JSON.parse(r.polygon) : null,
    }));
  }

  async adminCreate(data: {
    name: string;
    deliveryPrice: number;
    polygonLocation: any;
  }) {
    if (!data?.name || !String(data.name).trim()) {
      throw new BadRequestException('name is required');
    }

    const priceNum = Number(data.deliveryPrice);
    if (!Number.isFinite(priceNum) || priceNum < 0) {
      throw new BadRequestException('deliveryPrice must be >= 0');
    }

    const polygon = this.validatePolygon(data.polygonLocation);
    const price = new Prisma.Decimal(priceNum.toFixed(2));
    const geoJson = JSON.stringify(polygon);

    const rows = await this.prisma.$queryRaw<any[]>`
      INSERT INTO "Zone" (id, name, "deliveryPrice", "polygonLocation", "createdAt", "updatedAt")
      VALUES (
        gen_random_uuid(),
        ${String(data.name).trim()},
        ${price}::numeric,
        ST_SetSRID(ST_GeomFromGeoJSON(${geoJson}), 4326),
        NOW(),
        NOW()
      )
      RETURNING id, name, "deliveryPrice", ST_AsGeoJSON("polygonLocation") AS polygon, "createdAt", "updatedAt";
    `;

    const row = rows[0];
    return {
      ...row,
      polygonLocation: row.polygon ? JSON.parse(row.polygon) : null,
    };
  }

  private async getZoneRowOrThrow(id: string) {
    if (!UUID_REGEX.test(id)) {
      throw new NotFoundException('Zone not found');
    }
    const rows = await this.prisma.$queryRaw<any[]>`
      SELECT
        id,
        name,
        "deliveryPrice",
        ST_AsGeoJSON("polygonLocation") AS polygon,
        "createdAt",
        "updatedAt"
      FROM "Zone"
      WHERE id = ${id}::uuid
      LIMIT 1;
    `;
    if (!rows.length) throw new NotFoundException('Zone not found');
    return rows[0];
  }

  async adminUpdate(
    id: string,
    data: {
      name?: string;
      deliveryPrice?: number;
      polygonLocation?: any;
    },
  ) {
    const existing = await this.getZoneRowOrThrow(id);

    const sets: string[] = [];

    if (data.name !== undefined) {
      if (!String(data.name).trim()) {
        throw new BadRequestException('name cannot be empty');
      }
      sets.push(`name = '${String(data.name).trim().replace(/'/g, "''")}'`);
    }

    let newPrice: Prisma.Decimal | null = null;
    if (data.deliveryPrice !== undefined) {
      const priceNum = Number(data.deliveryPrice);
      if (!Number.isFinite(priceNum) || priceNum < 0) {
        throw new BadRequestException('deliveryPrice must be >= 0');
      }
      newPrice = new Prisma.Decimal(priceNum.toFixed(2));
    }

    let polygonGeoJson: string | null = null;
    if (data.polygonLocation !== undefined) {
      const polygon = this.validatePolygon(data.polygonLocation);
      polygonGeoJson = JSON.stringify(polygon);
    }

    // Use sequential safe raw queries with parameters
    if (data.name !== undefined) {
      await this.prisma.$executeRaw`
        UPDATE "Zone" SET name = ${String(data.name).trim()}, "updatedAt" = NOW()
        WHERE id = ${id}::uuid;
      `;
    }

    if (newPrice !== null) {
      await this.prisma.$executeRaw`
        UPDATE "Zone" SET "deliveryPrice" = ${newPrice}::numeric, "updatedAt" = NOW()
        WHERE id = ${id}::uuid;
      `;
    }

    if (polygonGeoJson !== null) {
      await this.prisma.$executeRaw`
        UPDATE "Zone"
        SET "polygonLocation" = ST_SetSRID(ST_GeomFromGeoJSON(${polygonGeoJson}), 4326),
            "updatedAt" = NOW()
        WHERE id = ${id}::uuid;
      `;
    }

    const row = await this.getZoneRowOrThrow(id);
    return {
      ...row,
      polygonLocation: row.polygon ? JSON.parse(row.polygon) : null,
    };
  }

  async adminDelete(id: string) {
    await this.getZoneRowOrThrow(id);
    await this.prisma.$executeRaw`DELETE FROM "Zone" WHERE id = ${id}::uuid;`;
    return { message: 'Zone deleted successfully' };
  }

  async checkZone(rawLat: number, rawLng: number) {
    const lat = Number(rawLat);
    const lng = Number(rawLng);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      throw new BadRequestException('lat must be between -90 and 90');
    }
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
      throw new BadRequestException('lng must be between -180 and 180');
    }

    const rows = await this.prisma.$queryRaw<any[]>`
      SELECT
        id,
        name,
        "deliveryPrice"
      FROM "Zone"
      WHERE ST_Contains(
        "polygonLocation",
        ST_SetSRID(ST_MakePoint(${lng}::float, ${lat}::float), 4326)
      )
      LIMIT 1;
    `;

    if (!rows.length) {
      return { insideZone: false, zone: null };
    }

    const z = rows[0];
    return {
      insideZone: true,
      zone: {
        id: z.id,
        name: z.name,
        deliveryPrice: z.deliveryPrice,
      },
    };
  }

  async findDeliveryPriceByPoint(
    lat?: number,
    lng?: number,
  ): Promise<Prisma.Decimal | null> {
    if (lat === undefined || lng === undefined) return null;
    const latNum = Number(lat);
    const lngNum = Number(lng);
    if (
      !Number.isFinite(latNum) ||
      !Number.isFinite(lngNum) ||
      latNum < -90 ||
      latNum > 90 ||
      lngNum < -180 ||
      lngNum > 180
    ) {
      return null;
    }

    const rows = await this.prisma.$queryRaw<any[]>`
      SELECT "deliveryPrice"
      FROM "Zone"
      WHERE ST_Contains(
        "polygonLocation",
        ST_SetSRID(ST_MakePoint(${lngNum}::float, ${latNum}::float), 4326)
      )
      LIMIT 1;
    `;

    if (!rows.length) return null;
    return new Prisma.Decimal(rows[0].deliveryPrice);
  }
}
