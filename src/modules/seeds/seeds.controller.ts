import { Controller, Get, Post, Body } from '@nestjs/common';
import { SeedsService } from './seeds.service';

@Controller('seeds')
export class SeedsController {
  constructor(private readonly seedsService: SeedsService) {}

  @Get('categories')
  async seedCategories() {
    return this.seedsService.seedCategories();
  }

  @Post('admin')
  async seedAdmin(
    @Body('firebaseUid') firebaseUid: string,
    @Body('phone') phone: string,
    @Body('name') name: string,
  ) {
    return this.seedsService.seedAdmin(firebaseUid, phone, name);
  }
}
