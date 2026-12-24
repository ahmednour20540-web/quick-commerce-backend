import {
  Controller,
  Get,
  Post,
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
import { PrescriptionStatus, UserRole } from '@prisma/client';
import { PrescriptionsService } from './prescriptions.service';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

@Controller('prescriptions')
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles(UserRole.CUSTOMER)
export class CustomerPrescriptionsController {
  constructor(
    private readonly prescriptionsService: PrescriptionsService,
  ) {}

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
    return this.prescriptionsService.uploadPrescriptionImage(file);
  }

  @Post()
  async create(
    @Req() req: any,
    @Body() body: { pharmacyId: string; imageUrl: string },
  ) {
    return this.prescriptionsService.customerCreate(req.user.uid, body);
  }

  @Get()
  async list(
    @Req() req: any,
    @Query('status') status?: PrescriptionStatus,
  ) {
    return this.prescriptionsService.customerList(req.user.uid, status);
  }

  @Get(':id')
  async getOne(@Req() req: any, @Param('id') id: string) {
    return this.prescriptionsService.customerGetOne(req.user.uid, id);
  }

  @Post(':id/approve')
  async approve(@Req() req: any, @Param('id') id: string) {
    return this.prescriptionsService.customerApprove(req.user.uid, id);
  }

  @Post(':id/reject')
  async reject(@Req() req: any, @Param('id') id: string) {
    return this.prescriptionsService.customerReject(req.user.uid, id);
  }
}

@Controller('merchant/prescriptions')
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles(UserRole.MERCHANT)
export class MerchantPrescriptionsController {
  constructor(
    private readonly prescriptionsService: PrescriptionsService,
  ) {}

  @Get()
  async list(
    @Req() req: any,
    @Query('status') status?: PrescriptionStatus,
  ) {
    return this.prescriptionsService.merchantList(req.user.uid, status);
  }

  @Get(':id')
  async getOne(@Req() req: any, @Param('id') id: string) {
    return this.prescriptionsService.merchantGetOne(req.user.uid, id);
  }

  @Post(':id/quote')
  async quote(
    @Req() req: any,
    @Param('id') id: string,
    @Body()
    body: {
      items: { medicineName: string; price: number; quantity: number }[];
    },
  ) {
    return this.prescriptionsService.merchantQuote(
      req.user.uid,
      id,
      body?.items,
    );
  }

  @Post(':id/reject')
  async reject(@Req() req: any, @Param('id') id: string) {
    return this.prescriptionsService.merchantReject(req.user.uid, id);
  }
}
