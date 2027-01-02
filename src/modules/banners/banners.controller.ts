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
  UseInterceptors,
  UploadedFile,
  ParseFilePipe,
  MaxFileSizeValidator,
  FileTypeValidator,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { UserRole } from '@prisma/client';
import { BannersService } from './banners.service';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

@Controller('admin/banners')
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminBannersController {
  constructor(private readonly bannersService: BannersService) {}

  @Get()
  async list() {
    return this.bannersService.adminList();
  }

  @Post('upload')
  @UseInterceptors(FileInterceptor('file'))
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
    return this.bannersService.uploadBannerImage(file);
  }

  @Post()
  async create(
    @Body()
    body: {
      imageUrl: string;
      targetLink?: string;
      placement?: string;
      isActive?: boolean;
      startDate?: string;
      endDate?: string;
    },
  ) {
    return this.bannersService.adminCreate(body);
  }

  @Put(':id')
  async update(
    @Param('id') id: string,
    @Body()
    body: {
      imageUrl?: string;
      targetLink?: string | null;
      placement?: string;
      isActive?: boolean;
      startDate?: string | null;
      endDate?: string | null;
    },
  ) {
    return this.bannersService.adminUpdate(id, body);
  }

  @Delete(':id')
  async delete(@Param('id') id: string) {
    return this.bannersService.adminDelete(id);
  }
}

@Controller('banners')
export class PublicBannersController {
  constructor(private readonly bannersService: BannersService) {}

  /**
   * GET /banners?placement=HOME|STORE|EMPTY_CART|ALL (optional)
   * - If placement omitted → all active banners (backward compatible)
   * - If placement=HOME → returns HOME + ALL banners
   * - If placement=STORE → returns STORE + ALL banners
   * - If placement=EMPTY_CART → returns EMPTY_CART + ALL banners
   * - If placement=ALL → returns all active banners (no filter)
   */
  @Get()
  async list(@Query('placement') placement?: string) {
    return this.bannersService.publicList(placement);
  }
}
