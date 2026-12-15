import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Put,
  Query,
  UseInterceptors,
  UploadedFile,
  ParseFilePipe,
  MaxFileSizeValidator,
  FileTypeValidator,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CatalogService } from './catalog.service';
import { MasterProductStatus, Prisma } from '@prisma/client';

@Controller('catalog')
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  // 1. إحصائيات
  @Get('stats')
  async getStats() {
    return this.catalogService.getStats();
  }

  // 2. جلب المنتجات
  @Get('products')
  async getProducts(
    @Query('status') status?: MasterProductStatus,
    @Query('search') search?: string,
  ) {
    return this.catalogService.getProducts(status, search);
  }

  // 3. إنشاء منتج
  @Post('products')
  async createProduct(@Body() data: Prisma.MasterProductUncheckedCreateInput) {
    return this.catalogService.createProduct(data);
  }

  // 4. تحديث حالة منتج (لازم يكون بعد bulk-status عشان المسارات متتعارضش)
  @Patch('products/bulk-status')
  async bulkUpdateStatus(
    @Body('ids') ids: string[],
    @Body('status') status: MasterProductStatus,
  ) {
    return this.catalogService.bulkUpdateStatus(ids, status);
  }

  // 5. تحديث حالة منتج واحد
  @Patch('products/:id/status')
  async updateStatus(
    @Param('id') id: string,
    @Body('status') status: MasterProductStatus,
  ) {
    return this.catalogService.updateStatus(id, status);
  }

  // 6. تعديل منتج
  @Put('products/:id')
  async editProduct(
    @Param('id') id: string,
    @Body() data: Prisma.MasterProductUncheckedUpdateInput,
  ) {
    return this.catalogService.editProduct(id, data);
  }

  // 7. رفع الصورة (مع خيار المعالجة)
  // POST /catalog/upload?process=true (معالجة فورية) أو ?process=false (خام)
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
    @Query('process') process?: string,
  ) {
    const shouldProcess = process === 'true';
    return this.catalogService.uploadCatalogImage(file, shouldProcess);
  }

  // 8. معالجة جماعية (Bulk) - لازم تكون قبل :id/process عشان المسارات متتعارضش
  @Post('products/process-bulk')
  async bulkProcess(@Body('ids') ids: string[]) {
    return this.catalogService.bulkProcessImages(ids);
  }

  // 9. معالجة صورة منتج واحد (زرار "شيل الخلفية")
  @Post('products/:id/process')
  async processProduct(@Param('id') id: string) {
    return this.catalogService.processProductImage(id);
  }
}
