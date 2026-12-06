import { Controller, Get, Post, Param, Query } from '@nestjs/common';
import { StoresService } from './stores.service';

@Controller('stores')
export class StoresController {
  constructor(private readonly storesService: StoresService) {}

  @Get('nearby')
  async findNearby(
    @Query('lat') lat: string,
    @Query('lng') lng: string,
    @Query('radius') radius?: string,
  ) {
    const latitude = parseFloat(lat);
    const longitude = parseFloat(lng);
    const radiusInMeters = radius ? parseInt(radius) : 15000;
    return this.storesService.findNearby(latitude, longitude, radiusInMeters);
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    return this.storesService.findOne(id);
  }

  // زرار مؤقت للاختبار (هنمسحه بعد ما نخلص)
  @Post('seed')
  async seed() {
    return this.storesService.seedStore();
  }
}
