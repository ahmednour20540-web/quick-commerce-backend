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
import { StoreProductsService } from './store-products.service';
import { StoreProductStatus, UserRole } from '@prisma/client';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

// ==========================================
// PUBLIC CONTROLLER
// ==========================================
@Controller()
export class PublicStoreProductsController {
  constructor(
    private readonly storeProductsService: StoreProductsService,
  ) {}

  /** GET /stores/:storeId/products */
  @Get('stores/:storeId/products')
  async listByStore(@Param('storeId') storeId: string) {
    return this.storeProductsService.publicListByStore(storeId);
  }

  /** GET /products/:id */
  @Get('products/:id')
  async getOne(@Param('id') id: string) {
    return this.storeProductsService.publicGetOne(id);
  }
}

// ==========================================
// MERCHANT CONTROLLER
// ==========================================
@Controller('merchant/products')
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles(UserRole.MERCHANT)
export class MerchantStoreProductsController {
  constructor(
    private readonly storeProductsService: StoreProductsService,
  ) {}

  /** GET /merchant/products?status=PENDING */
  @Get()
  async list(@Req() req: any, @Query('status') status?: StoreProductStatus) {
    return this.storeProductsService.merchantList(req.user.uid, { status });
  }

  /** GET /merchant/products/:id */
  @Get(':id')
  async getOne(@Req() req: any, @Param('id') id: string) {
    return this.storeProductsService.merchantGetOne(req.user.uid, id);
  }

  /** POST /merchant/products */
  @Post()
  async create(@Req() req: any, @Body() data: any) {
    return this.storeProductsService.merchantCreate(req.user.uid, data);
  }

  /** PUT /merchant/products/:id */
  @Put(':id')
  async update(
    @Req() req: any,
    @Param('id') id: string,
    @Body() data: any,
  ) {
    return this.storeProductsService.merchantUpdate(req.user.uid, id, data);
  }

  /** DELETE /merchant/products/:id */
  @Delete(':id')
  async delete(@Req() req: any, @Param('id') id: string) {
    return this.storeProductsService.merchantDelete(req.user.uid, id);
  }

  /** POST /merchant/products/upload */
  @Post('upload')
  @UseInterceptors(FileInterceptor('image'))
  async uploadImage(
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: 5 * 1024 * 1024 }),
          new FileTypeValidator({ fileType: '.(png|jpeg|jpg)' }),
        ],
      }),
    )
    file: Express.Multer.File,
  ) {
    return this.storeProductsService.uploadProductImage(file);
  }
}

// ==========================================
// ADMIN CONTROLLER
// ==========================================
@Controller('admin/store-products')
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminStoreProductsController {
  constructor(
    private readonly storeProductsService: StoreProductsService,
  ) {}

  /** GET /admin/store-products?status=&merchantId=&subCategoryId= */
  @Get()
  async list(
    @Query('status') status?: StoreProductStatus,
    @Query('merchantId') merchantId?: string,
    @Query('subCategoryId') subCategoryId?: string,
  ) {
    return this.storeProductsService.adminList({
      status,
      merchantId,
      subCategoryId,
    });
  }

  /** GET /admin/store-products/:id */
  @Get(':id')
  async getOne(@Param('id') id: string) {
    return this.storeProductsService.adminGetOne(id);
  }

  /** PATCH /admin/store-products/:id/approve */
  @Patch(':id/approve')
  async approve(@Param('id') id: string) {
    return this.storeProductsService.adminApprove(id);
  }

  /** PATCH /admin/store-products/:id/reject */
  @Patch(':id/reject')
  async reject(
    @Param('id') id: string,
    @Body('reason') reason: string,
  ) {
    return this.storeProductsService.adminReject(id, reason);
  }

  /** PATCH /admin/store-products/:id/out-of-stock */
  @Patch(':id/out-of-stock')
  async setOutOfStock(@Param('id') id: string) {
    return this.storeProductsService.adminSetOutOfStock(id);
  }

  /** POST /admin/store-products/bulk/approve */
  @Post('bulk/approve')
  async bulkApprove(@Body('ids') ids: string[]) {
    return this.storeProductsService.adminBulkApprove(ids);
  }

  /** POST /admin/store-products/bulk/reject */
  @Post('bulk/reject')
  async bulkReject(
    @Body('ids') ids: string[],
    @Body('reason') reason: string,
  ) {
    return this.storeProductsService.adminBulkReject(ids, reason);
  }
}
