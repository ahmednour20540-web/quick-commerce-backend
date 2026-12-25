import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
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

  @Get()
  async list() {
    return this.bannersService.publicList();
  }
}
