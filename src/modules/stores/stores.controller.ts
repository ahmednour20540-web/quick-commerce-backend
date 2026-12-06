import { Controller, Get, Post, Body, Param, Query } from '@nestjs/common';
import { StoresService } from './stores.service';
import { Prisma } from '@prisma/client';

@Controller('stores')
export class StoresController {
  constructor(private readonly storesService: StoresService) {}

  @Post()
  async create(@Body() data: Prisma.StoreCreateInput) {
    return this.storesService.create(data);
  }

  @Get('nearby')
  async findNearby(
    @Query('lat') lat: string,
    @Query('lng') lng: string,
    @Query('radius') radius?: string,
  ) {
    const latitude = parseFloat(lat);
    const longitude = parseFloat(lng);
    
    // لو التطبيق بعت مسافة نستخدمها، لو مبعتش بنستخدم 15000 متر (15 كيلو) كافتراضي
    const radiusInMeters = radius ? parseInt(radius) : 15000; 

    return this.storesService.findNearby(latitude, longitude, radiusInMeters);
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    return this.storesService.findOne(id);
  }
}
