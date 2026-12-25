import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { RatingsService } from './ratings.service';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

@Controller('ratings')
export class RatingsController {
  constructor(private readonly ratingsService: RatingsService) {}

  @Post()
  @UseGuards(FirebaseAuthGuard, RolesGuard)
  @Roles(UserRole.CUSTOMER)
  async create(
    @Req() req: any,
    @Body()
    body: {
      orderId: string;
      stars: number;
      comment?: string;
      merchantId?: string;
      captainId?: string;
    },
  ) {
    return this.ratingsService.create(req.user.uid, body);
  }

  @Get('merchant/:merchantId')
  async listByMerchant(
    @Param('merchantId') merchantId: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.ratingsService.listByMerchant(
      merchantId,
      page ? Math.max(1, parseInt(page, 10) || 1) : 1,
      limit ? Math.min(100, Math.max(1, parseInt(limit, 10) || 20)) : 20,
    );
  }

  @Get('captain/:captainId')
  async listByCaptain(
    @Param('captainId') captainId: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.ratingsService.listByCaptain(
      captainId,
      page ? Math.max(1, parseInt(page, 10) || 1) : 1,
      limit ? Math.min(100, Math.max(1, parseInt(limit, 10) || 20)) : 20,
    );
  }
}
