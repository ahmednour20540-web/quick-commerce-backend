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

  // 1. إحصائيات الأدراج
  @Get('stats')
  async getStats() {
    return this.catalogService.getStats();
  }

  // 2. جلب المنتجات والبحث
  @Get('products')
  async getProducts(
    @Query('status') status?: MasterProductStatus,
    @Query('search') search?: string,
  ) {
    return this.catalogService.getProducts(status, search);
  }

  // 3. إنشاء منتج جديد
  @Post('products')
  async createProduct(@Body() data: Prisma.MasterProductUncheckedCreateInput) {
    return this.catalogService.createProduct(data);
  }

  // 4. تحديث حالة منتج واحد
  @Patch('products/:id/status')
  async updateStatus(
    @Param('id') id: string,
    @Body('status') status: MasterProductStatus,
  ) {
    return this.catalogService.updateStatus(id, status);
  }

  // 5. تحديث حالة مجموعة منتجات (Bulk) - لازم تكون قبل مسار الـ :id عشان ميتلخبطش
  @Patch('products/bulk-status')
  async bulkUpdateStatus(
    @Body('ids') ids: string[],
    @Body('status') status: MasterProductStatus,
  ) {
    return this.catalogService.bulkUpdateStatus(ids, status);
  }

  // 6. تعديل منتج
  @Put('products/:id')
  async editProduct(
    @Param('id') id: string,
    @Body() data: Prisma.MasterProductUncheckedUpdateInput,
  ) {
    return this.catalogService.editProduct(id, data);
  }

  // 7. رفع الصور (الموجود من قبل)
  @Post('upload')
  @UseInterceptors(FileInterceptor('image'))
  async uploadImage(
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: 5 * 1024 * 1024 }), // 5 ميجا
          new FileTypeValidator({ fileType: '.(png|jpeg|jpg)' }), // صور بس
        ],
      }),
    )
    file: Express.Multer.File,
  ) {
    return this.catalogService.uploadCatalogImage(file);
  }
}
