import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { DisputesService } from './disputes.service';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

@Controller('disputes')
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles(UserRole.CUSTOMER, UserRole.CAPTAIN)
export class DisputesController {
  constructor(private readonly disputesService: DisputesService) {}

  @Post()
  async create(
    @Req() req: any,
    @Body() body: { orderId: string; issueDescription: string },
  ) {
    return this.disputesService.create(req.user.uid, body);
  }

  @Get()
  async list(@Req() req: any) {
    return this.disputesService.listByUser(req.user.uid);
  }
}

@Controller('admin/disputes')
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminDisputesController {
  constructor(private readonly disputesService: DisputesService) {}

  @Get()
  async list(@Query('status') status?: string) {
    return this.disputesService.adminList(status);
  }

  @Get(':id')
  async getOne(@Param('id') id: string) {
    return this.disputesService.adminGetOne(id);
  }

  @Patch(':id/reply')
  async reply(@Param('id') id: string, @Body('adminReply') adminReply: string) {
    return this.disputesService.adminReply(id, adminReply);
  }

  @Patch(':id/refund')
  async refund(
    @Param('id') id: string,
    @Body('refundAmount') refundAmount: number,
    @Body('adminReply') adminReply?: string,
  ) {
    return this.disputesService.adminRefund(id, refundAmount, adminReply);
  }
}
