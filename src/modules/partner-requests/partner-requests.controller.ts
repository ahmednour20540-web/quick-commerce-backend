
import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PartnerRequestsService } from './partner-requests.service';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

@Controller('partner-requests')
export class PartnerRequestsController {
  constructor(
    private readonly partnerRequestsService: PartnerRequestsService,
  ) {}

  @Post()
  async create(
    @Body()
    body: {
      type: string;
      name: string;
      phone: string;
      businessName?: string;
      vehicleType?: string;
    },
  ) {
    return this.partnerRequestsService.create(body);
  }
}

@Controller('admin/partner-requests')
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminPartnerRequestsController {
  constructor(
    private readonly partnerRequestsService: PartnerRequestsService,
  ) {}

  @Get()
  async list(@Query('status') status?: string) {
    return this.partnerRequestsService.adminList(status);
  }

  @Get(':id')
  async getOne(@Param('id') id: string) {
    return this.partnerRequestsService.adminGetOne(id);
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body()
    body: {
      status?: string;
      type?: string;
      name?: string;
      phone?: string;
      businessName?: string | null;
      vehicleType?: string | null;
    },
  ) {
    return this.partnerRequestsService.adminUpdate(id, body);
  }
}
