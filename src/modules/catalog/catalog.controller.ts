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
  UseGuards,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CatalogService } from './catalog.service';
import { MasterProductStatus, Prisma, UserRole } from '@prisma/client';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

@Controller(['admin/catalog', 'catalog'])
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @Get('stats')
  async getStats() {
    return this.catalogService.getStats();
  }

  @Get('products')
  async getProducts(
    @Query('status') status?: MasterProductStatus,
    @Query('search') search?: string,
  ) {
    return this.catalogService.getProducts(status, search);
  }

  @Post('products')
  async createProduct(@Body() data: Prisma.MasterProductUncheckedCreateInput) {
    return this.catalogService.createProduct(data);
  }

  @Patch('products/bulk-status')
  async bulkUpdateStatus(
    @Body('ids') ids: string[],
    @Body('status') status: MasterProductStatus,
  ) {
    return this.catalogService.bulkUpdateStatus(ids, status);
  }

  @Patch('products/:id/status')
  async updateStatus(
    @Param('id') id: string,
    @Body('status') status: MasterProductStatus,
  ) {
    return this.catalogService.updateStatus(id, status);
  }

  @Put('products/:id')
  async editProduct(
    @Param('id') id: string,
    @Body() data: Prisma.MasterProductUncheckedUpdateInput,
  ) {
    return this.catalogService.editProduct(id, data);
  }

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

  @Post('products/process-bulk')
  async bulkProcess(@Body('ids') ids: string[]) {
    return this.catalogService.bulkProcessImages(ids);
  }

  @Post('products/:id/process')
  async processProduct(@Param('id') id: string) {
    return this.catalogService.processProductImage(id);
  }
}
