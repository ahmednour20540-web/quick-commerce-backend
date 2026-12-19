import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CategoriesService } from './categories.service';
import { Prisma, UserRole } from '@prisma/client';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

@Controller()
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  // ==========================================
  // PUBLIC (للعميل - بدون حماية)
  // ==========================================

  /** GET /categories */
  @Get('categories')
  async getAll() {
    return this.categoriesService.findAllMasterWithSubs();
  }

  /** GET /master-categories */
  @Get('master-categories')
  async getMaster() {
    return this.categoriesService.findAllMaster();
  }

  /** GET /sub-categories?masterCategoryId=xxx */
  @Get('sub-categories')
  async getSub(@Query('masterCategoryId') masterCategoryId?: string) {
    return this.categoriesService.findAllSub(masterCategoryId);
  }

  /** GET /master-categories/:id */
  @Get('master-categories/:id')
  async getMasterById(@Param('id') id: string) {
    return this.categoriesService.findOneMaster(id);
  }

  /** GET /sub-categories/:id */
  @Get('sub-categories/:id')
  async getSubById(@Param('id') id: string) {
    return this.categoriesService.findOneSub(id);
  }

  // ==========================================
  // ADMIN - Master Categories (محمية)
  // ==========================================

  @Post('admin/master-categories')
  @UseGuards(FirebaseAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  async createMaster(@Body() data: Prisma.MasterCategoryCreateInput) {
    return this.categoriesService.createMaster(data);
  }

  @Put('admin/master-categories/:id')
  @UseGuards(FirebaseAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  async updateMaster(
    @Param('id') id: string,
    @Body() data: Prisma.MasterCategoryUpdateInput,
  ) {
    return this.categoriesService.updateMaster(id, data);
  }

  @Delete('admin/master-categories/:id')
  @UseGuards(FirebaseAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  async deleteMaster(@Param('id') id: string) {
    return this.categoriesService.deleteMaster(id);
  }

  // ==========================================
  // ADMIN - Sub Categories (محمية)
  // ==========================================

  @Post('admin/sub-categories')
  @UseGuards(FirebaseAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  async createSub(@Body() data: Prisma.SubCategoryUncheckedCreateInput) {
    return this.categoriesService.createSub(data);
  }

  @Put('admin/sub-categories/:id')
  @UseGuards(FirebaseAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  async updateSub(
    @Param('id') id: string,
    @Body() data: Prisma.SubCategoryUpdateInput,
  ) {
    return this.categoriesService.updateSub(id, data);
  }

  @Delete('admin/sub-categories/:id')
  @UseGuards(FirebaseAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  async deleteSub(@Param('id') id: string) {
    return this.categoriesService.deleteSub(id);
  }
}
