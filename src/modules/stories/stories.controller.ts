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
import { StoriesService } from './stories.service';
import { StoryMediaType, StoryStatus, UserRole } from '@prisma/client';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

@Controller('merchant/stories')
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles(UserRole.MERCHANT)
export class MerchantStoriesController {
  constructor(private readonly storiesService: StoriesService) {}

  @Get()
  async list(@Req() req: any) {
    return this.storiesService.merchantList(req.user.uid);
  }

  @Get(':id')
  async getOne(@Req() req: any, @Param('id') id: string) {
    return this.storiesService.merchantGetOne(req.user.uid, id);
  }

  @Post()
  async create(@Req() req: any, @Body() data: any) {
    return this.storiesService.merchantCreate(req.user.uid, data);
  }

  @Put(':id')
  async update(@Req() req: any, @Param('id') id: string, @Body() data: any) {
    return this.storiesService.merchantUpdate(req.user.uid, id, data);
  }

  @Delete(':id')
  async delete(@Req() req: any, @Param('id') id: string) {
    return this.storiesService.merchantDelete(req.user.uid, id);
  }

  @Post('upload')
  @UseInterceptors(FileInterceptor('file'))
  async uploadMedia(
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: 50 * 1024 * 1024 }),
          new FileTypeValidator({
            fileType: '.(png|jpeg|jpg|webp|mp4|mov|webm)',
          }),
        ],
      }),
    )
    file: Express.Multer.File,
    @Query('mediaType') mediaType?: string,
  ) {
    const type = (mediaType || 'IMAGE').toUpperCase() as 'IMAGE' | 'VIDEO';
    return this.storiesService.uploadStoryMedia(file, type);
  }
}

@Controller('admin/stories')
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminStoriesController {
  constructor(private readonly storiesService: StoriesService) {}

  @Get()
  async list(
    @Query('status') status?: StoryStatus,
    @Query('merchantId') merchantId?: string,
  ) {
    return this.storiesService.adminList(status, merchantId);
  }

  @Get(':id')
  async getOne(@Param('id') id: string) {
    return this.storiesService.adminGetOne(id);
  }

  @Patch(':id/approve')
  async approve(@Param('id') id: string) {
    return this.storiesService.adminApprove(id);
  }

  @Patch(':id/reject')
  async reject(@Param('id') id: string, @Body('reason') reason: string) {
    return this.storiesService.adminReject(id, reason);
  }
}

@Controller('stories')
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles(UserRole.CUSTOMER)
export class PublicStoriesController {
  constructor(private readonly storiesService: StoriesService) {}

  @Get()
  async list() {
    return this.storiesService.publicList();
  }

  @Post(':id/view')
  async view(@Req() req: any, @Param('id') id: string) {
    return this.storiesService.publicViewStory(req.user.uid, id);
  }

  @Post(':id/click')
  async click(@Req() req: any, @Param('id') id: string) {
    return this.storiesService.publicClickStory(req.user.uid, id);
  }
}
