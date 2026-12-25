import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PromoCodesService } from './promo-codes.service';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

@Controller('admin/promo-codes')
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class PromoCodesController {
  constructor(private readonly promoCodesService: PromoCodesService) {}

  @Get()
  async list() {
    return this.promoCodesService.adminList();
  }

  @Post()
  async create(
    @Body()
    body: {
      code: string;
      discountType: string;
      discountValue: number;
      maxUses: number;
      expiryDate: string;
      status?: string;
    },
  ) {
    return this.promoCodesService.adminCreate(body);
  }

  @Put(':id')
  async update(
    @Param('id') id: string,
    @Body()
    body: {
      code?: string;
      discountType?: string;
      discountValue?: number;
      maxUses?: number;
      expiryDate?: string;
      status?: string;
    },
  ) {
    return this.promoCodesService.adminUpdate(id, body);
  }

  @Delete(':id')
  async delete(@Param('id') id: string) {
    return this.promoCodesService.adminDelete(id);
  }
}
