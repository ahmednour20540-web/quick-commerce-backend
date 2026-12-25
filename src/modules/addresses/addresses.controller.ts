import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Body,
  Param,
  Req,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AddressesService } from './addresses.service';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

@Controller('addresses')
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles(UserRole.CUSTOMER)
export class AddressesController {
  constructor(private readonly addressesService: AddressesService) {}

  @Get()
  async list(@Req() req: any) {
    return this.addressesService.list(req.user.uid);
  }

  @Post()
  async create(
    @Req() req: any,
    @Body()
    body: {
      label: string;
      details: string;
      lat: number;
      lng: number;
      isDefault?: boolean;
    },
  ) {
    return this.addressesService.create(req.user.uid, body);
  }

  @Put(':id')
  async update(
    @Req() req: any,
    @Param('id') id: string,
    @Body()
    body: {
      label?: string;
      details?: string;
      lat?: number;
      lng?: number;
    },
  ) {
    return this.addressesService.update(req.user.uid, id, body);
  }

  @Delete(':id')
  async remove(@Req() req: any, @Param('id') id: string) {
    return this.addressesService.remove(req.user.uid, id);
  }

  @Patch(':id/default')
  async setDefault(@Req() req: any, @Param('id') id: string) {
    return this.addressesService.setDefault(req.user.uid, id);
  }
}
