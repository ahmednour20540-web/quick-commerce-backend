import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
} from '@nestjs/common';
import { CaptainsService } from './captains.service';
import { CaptainStatus } from '@prisma/client';

@Controller('captains')
export class CaptainsController {
  constructor(private readonly captainsService: CaptainsService) {}

  @Get(':id')
  async findOne(@Param('id') id: string) {
    return this.captainsService.findOne(id);
  }

  @Patch(':id/status')
  async updateStatus(
    @Param('id') id: string,
    @Body('status') status: CaptainStatus,
  ) {
    return this.captainsService.updateStatus(id, status);
  }

  @Post('favorites')
  async addFavorite(
    @Body('customerId') customerId: string,
    @Body('captainId') captainId: string,
  ) {
    return this.captainsService.addFavorite(customerId, captainId);
  }

  @Get('favorites/:customerId')
  async getFavorites(@Param('customerId') customerId: string) {
    return this.captainsService.getFavorites(customerId);
  }

  @Delete('favorites')
  async removeFavorite(
    @Body('customerId') customerId: string,
    @Body('captainId') captainId: string,
  ) {
    return this.captainsService.removeFavorite(customerId, captainId);
  }
}
