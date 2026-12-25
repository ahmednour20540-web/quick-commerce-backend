import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Body,
  Param,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AdminRole, UserRole } from '@prisma/client';
import { AdminsService } from './admins.service';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

@Controller('admin/admins')
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminsController {
  constructor(private readonly adminsService: AdminsService) {}

  @Get()
  async list(@Req() req: any) {
    return this.adminsService.list(req.user.uid);
  }

  @Post()
  async create(
    @Req() req: any,
    @Body()
    body: {
      name: string;
      phone: string;
      email: string;
      password: string;
      adminRole?: AdminRole;
    },
  ) {
    return this.adminsService.create(req.user.uid, body);
  }

  @Put(':id')
  async update(
    @Req() req: any,
    @Param('id') id: string,
    @Body()
    body: {
      name?: string;
      phone?: string;
      email?: string;
      adminRole?: AdminRole;
      password?: string;
    },
  ) {
    return this.adminsService.update(req.user.uid, id, body);
  }

  @Patch(':id/status')
  async updateStatus(
    @Req() req: any,
    @Param('id') id: string,
    @Body('isSuspended') isSuspended: boolean,
  ) {
    return this.adminsService.updateStatus(req.user.uid, id, isSuspended);
  }
}
