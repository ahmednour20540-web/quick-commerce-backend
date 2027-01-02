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
  UseInterceptors,
  UploadedFile,
  ParseFilePipe,
  MaxFileSizeValidator,
  FileTypeValidator,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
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
   */
  @Get('me')
  async getMe(@Req() req: any) {
    return this.storesService.merchantGetMe(req.user.uid);
  }

  /**
   * PATCH /merchant/store/location
   * Body: { lat, lng, address? }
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
   * POST /admin/stores/upload
   * Upload a store image (logo / cover / gallery) → Cloudinary
   * multipart/form-data, field name: "image"
   * Max 5MB, formats: png/jpeg/jpg/webp
   * Returns: { url: "https://..." }
   */
  @Post('upload')
  @UseInterceptors(FileInterceptor('image'))
  async uploadImage(
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: 5 * 1024 * 1024 }),
          new FileTypeValidator({
            fileType: '.(png|jpeg|jpg|webp)',
          }),
        ],
      }),
    )
    file: Express.Multer.File,
  ) {
    return this.storesService.uploadStoreImage(file);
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
   * Body: { email, password, phone, name, storeType, storeName, address, lat, lng,
   *         logoUrl?, coverImageUrl?, galleryPhotos?[0..5], ... }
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
   */
  @Patch(':id/password')
  async updatePassword(
    @Param('id') id: string,
    @Body('newPassword') newPassword: string,
  ) {
    return this.storesService.updateMerchantPassword(id, newPassword);
  }

  /**
   * DELETE /admin/stores/:id/photos/:index
   * Remove a gallery photo by index (0-based)
   */
  @Delete(':id/photos/:index')
  async removeGalleryPhoto(
    @Param('id') id: string,
    @Param('index') index: string,
  ) {
    return this.storesService.removeGalleryPhoto(id, parseInt(index, 10));
  }

  /**
   * DELETE /admin/stores/:id/permanent
   * Hard Delete — SUPER_ADMIN only
   */
  @Delete(':id/permanent')
  async permanentDeleteMerchant(@Req() req: any, @Param('id') id: string) {
    return this.storesService.permanentDeleteMerchant(req.user.uid, id);
  }

  /**
   * DELETE /admin/stores/:id (Soft Delete → SUSPENDED)
   */
  @Delete(':id')
  async deleteMerchant(@Param('id') id: string) {
    return this.storesService.deleteMerchant(id);
  }
}
