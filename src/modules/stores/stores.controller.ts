import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { StoresService } from './stores.service';
import { StoreType, UserRole } from '@prisma/client';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

// ============================================
// PUBLIC
// ============================================
@Controller('stores')
export class StoresController {
  constructor(private readonly storesService: StoresService) {}

  /**
   * GET /stores/nearby?lat=30.04&lng=31.23&radius=15000
   */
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

  /**
   * GET /stores/:id
   */
  @Get(':id')
  async findOne(@Param('id') id: string) {
    return this.storesService.findOnePublic(id);
  }
}

// ============================================
// MERCHANT (Self)
// ============================================
@Controller('merchant/store')
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles(UserRole.MERCHANT)
export class MerchantStoresController {
  constructor(private readonly storesService: StoresService) {}

  /**
   * GET /merchant/store/me
   * Returns the merchant's full store data (including location + address)
   */
  @Get('me')
  async getMe(@Req() req: any) {
    return this.storesService.merchantGetMe(req.user.uid);
  }

  /**
   * PATCH /merchant/store/location
   * Body: { lat, lng, address? }
   * Updates PostGIS location + optional address (max 500 chars)
   */
  @Patch('location')
  async updateLocation(
    @Req() req: any,
    @Body('lat') lat: number,
    @Body('lng') lng: number,
    @Body('address') address?: string,
  ) {
    return this.storesService.merchantUpdateLocation(
      req.user.uid,
      lat,
      lng,
      address,
    );
  }
}

// ============================================
// ADMIN
// ============================================
@Controller('admin/stores')
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminStoresController {
  constructor(private readonly storesService: StoresService) {}

  /**
   * GET /admin/stores?status=APPROVED&storeType=grocery
   */
  @Get()
  async listAll(
    @Query('status') status?: string,
    @Query('storeType') storeType?: StoreType,
  ) {
    return this.storesService.listAll({ status, storeType });
  }

  /**
   * GET /admin/stores/:id
   */
  @Get(':id')
  async findOneAdmin(@Param('id') id: string) {
    return this.storesService.findOneAdmin(id);
  }

  /**
   * POST /admin/stores
   * Body: { email, password, phone, name, storeType, storeName, address, lat, lng, ... }
   */
  @Post()
  async createMerchant(@Body() data: any) {
    return this.storesService.createMerchant(data);
  }

  /**
   * PUT /admin/stores/:id
   */
  @Put(':id')
  async updateMerchant(@Param('id') id: string, @Body() data: any) {
    return this.storesService.updateMerchant(id, data);
  }

  /**
   * PATCH /admin/stores/:id/status
   * Body: { status: "APPROVED" | "REJECTED" | "PENDING" | "SUSPENDED" }
   */
  @Patch(':id/status')
  async updateStatus(
    @Param('id') id: string,
    @Body('status') status: string,
  ) {
    return this.storesService.updateStatus(id, status);
  }

  /**
   * PATCH /admin/stores/:id/open
   * Body: { isOpen: true | false }
   */
  @Patch(':id/open')
  async updateOpenStatus(
    @Param('id') id: string,
    @Body('isOpen') isOpen: boolean,
  ) {
    return this.storesService.updateOpenStatus(id, isOpen);
  }

  /**
   * PATCH /admin/stores/:id/password
   * Body: { newPassword: "NewPass@123456" }
   * Requires: 6+ chars, letter + digit
   */
  @Patch(':id/password')
  async updatePassword(
    @Param('id') id: string,
    @Body('newPassword') newPassword: string,
  ) {
    return this.storesService.updateMerchantPassword(id, newPassword);
  }

  /**
   * DELETE /admin/stores/:id (Soft Delete → SUSPENDED)
   */
  @Delete(':id')
  async deleteMerchant(@Param('id') id: string) {
    return this.storesService.deleteMerchant(id);
  }
}
