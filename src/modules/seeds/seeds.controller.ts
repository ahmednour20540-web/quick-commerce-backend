import { Controller, Get, Query } from '@nestjs/common';
import { SeedsService } from './seeds.service';

@Controller('seeds')
export class SeedsController {
  constructor(private readonly seedsService: SeedsService) {}

  @Get('categories')
  async seedCategories() {
    return this.seedsService.seedCategories();
  }

  @Get('admin')
  async seedAdmin(
    @Query('uid') uid: string,
    @Query('phone') phone: string,
    @Query('name') name: string,
  ) {
    return this.seedsService.seedAdmin(uid, phone, name);
  }
}
