import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { SeedsService } from './seeds.service';
import { UserRole } from '@prisma/client';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

@Controller('seeds')
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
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
