import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { ZonesService } from './zones.service';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

@Controller('zones')
export class ZonesController {
  constructor(private readonly zonesService: ZonesService) {}

  @Post('check')
  async check(@Body() body: { lat: number; lng: number }) {
    return this.zonesService.checkZone(body?.lat, body?.lng);
  }
}

@Controller('admin/zones')
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminZonesController {
  constructor(private readonly zonesService: ZonesService) {}

  @Get()
  async list() {
    return this.zonesService.adminList();
  }

  @Post()
  async create(
    @Body()
    body: {
      name: string;
      deliveryPrice: number;
      polygonLocation: any;
    },
  ) {
    return this.zonesService.adminCreate(body);
  }

  @Put(':id')
  async update(
    @Param('id') id: string,
    @Body()
    body: {
      name?: string;
      deliveryPrice?: number;
      polygonLocation?: any;
    },
  ) {
    return this.zonesService.adminUpdate(id, body);
  }

  @Delete(':id')
  async delete(@Param('id') id: string) {
    return this.zonesService.adminDelete(id);
  }
}
