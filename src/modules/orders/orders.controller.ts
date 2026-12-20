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
import { OrdersService } from './orders.service';
import { OrderStatus, UserRole } from '@prisma/client';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

// ==========================================
// CUSTOMER ORDERS
// ==========================================
@Controller('orders')
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles(UserRole.CUSTOMER)
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post()
  async create(@Req() req: any, @Body() data: any) {
    return this.ordersService.create(req.user.uid, data);
  }

  @Get('customer')
  async list(@Req() req: any) {
    return this.ordersService.listByCustomer(req.user.uid);
  }

  @Get(':id')
  async getOne(@Req() req: any, @Param('id') id: string) {
    return this.ordersService.getOne(req.user.uid, id, 'CUSTOMER');
  }

  @Patch(':id/cancel')
  async cancel(@Req() req: any, @Param('id') id: string) {
    return this.ordersService.cancel(req.user.uid, id);
  }
}

// ==========================================
// MERCHANT ORDERS
// ==========================================
@Controller('merchant/orders')
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles(UserRole.MERCHANT)
export class MerchantOrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get()
  async list(@Req() req: any, @Query('status') status?: OrderStatus) {
    return this.ordersService.merchantList(req.user.uid, status);
  }

  @Get(':id')
  async getOne(@Req() req: any, @Param('id') id: string) {
    return this.ordersService.merchantGetOne(req.user.uid, id);
  }

  @Post(':id/accept')
  async accept(@Req() req: any, @Param('id') id: string) {
    return this.ordersService.merchantAccept(req.user.uid, id);
  }

  @Post(':id/reject')
  async reject(
    @Req() req: any,
    @Param('id') id: string,
    @Body('reason') reason: string,
  ) {
    return this.ordersService.merchantReject(req.user.uid, id, reason);
  }

  @Post(':id/ready')
  async ready(@Req() req: any, @Param('id') id: string) {
    return this.ordersService.merchantReady(req.user.uid, id);
  }

  @Post(':id/confirm-handover')
  async confirmHandover(
    @Req() req: any,
    @Param('id') id: string,
    @Body('otp') otp: string,
  ) {
    return this.ordersService.merchantConfirmHandover(req.user.uid, id, otp);
  }
}

// ==========================================
// CAPTAIN ORDERS
// ==========================================
@Controller('captains/orders')
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles(UserRole.CAPTAIN)
export class CaptainOrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  /**
   * GET /captains/orders/available?page=1&limit=10&lat=30.04&lng=31.23
   * If lat/lng provided → includes distanceToStore + distanceToCustomer (km)
   */
  @Get('available')
  async available(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('lat') lat?: string,
    @Query('lng') lng?: string,
  ) {
    const p = page ? parseInt(page) : 1;
    const l = limit ? parseInt(limit) : 10;
    const latitude = lat ? parseFloat(lat) : undefined;
    const longitude = lng ? parseFloat(lng) : undefined;
    return this.ordersService.captainAvailableOrders(
      p,
      l,
      latitude,
      longitude,
    );
  }

  @Post(':id/accept')
  async accept(@Req() req: any, @Param('id') id: string) {
    return this.ordersService.captainAccept(req.user.uid, id);
  }

  /**
   * POST /captains/orders/:id/start
   * PICKED_UP → ON_THE_WAY
   */
  @Post(':id/start')
  async start(@Req() req: any, @Param('id') id: string) {
    return this.ordersService.captainStartDelivery(req.user.uid, id);
  }

  /**
   * POST /captains/orders/:id/deliver
   * ON_THE_WAY → DELIVERED (requires OTP)
   */
  @Post(':id/deliver')
  async deliver(
    @Req() req: any,
    @Param('id') id: string,
    @Body('otp') otp: string,
  ) {
    return this.ordersService.captainDeliver(req.user.uid, id, otp);
  }
}

// ==========================================
// ADMIN ORDERS
// ==========================================
@Controller('admin')
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminOrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get('orders/live')
  async live() {
    return this.ordersService.adminLiveOrders();
  }

  @Get('orders')
  async list(
    @Query('status') status?: OrderStatus,
    @Query('merchantId') merchantId?: string,
    @Query('captainId') captainId?: string,
  ) {
    return this.ordersService.adminList(status, merchantId, captainId);
  }

  @Get('orders/:id')
  async getOne(@Param('id') id: string) {
    return this.ordersService.adminGetOne(id);
  }

  @Patch('orders/:id/status')
  async updateStatus(
    @Param('id') id: string,
    @Body('status') status: OrderStatus,
  ) {
    return this.ordersService.adminUpdateStatus(id, status);
  }

  @Post('operations/assign-captain')
  async assignCaptain(
    @Body('orderId') orderId: string,
    @Body('captainId') captainId: string,
  ) {
    return this.ordersService.adminAssignCaptain(orderId, captainId);
  }
}
