import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { CaptainsService } from './captains.service';
import { UserRole } from '@prisma/client';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

// ==========================================
// CAPTAIN (Self)
// ==========================================
@Controller('captains')
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles(UserRole.CAPTAIN)
export class CaptainsController {
  constructor(private readonly captainsService: CaptainsService) {}

  /** GET /captains/me — بيانات الكابتن الحالي */
  @Get('me')
  async getMe(@Req() req: any) {
    return this.captainsService.captainGetMe(req.user.uid);
  }

  /** PATCH /captains/status — ONLINE / OFFLINE / BUSY */
  @Patch('status')
  async updateStatus(@Req() req: any, @Body('status') status: string) {
    return this.captainsService.captainUpdateStatus(req.user.uid, status);
  }

  /** POST /captains/location — { lat, lng } */
  @Post('location')
  async updateLocation(
    @Req() req: any,
    @Body('lat') lat: number,
    @Body('lng') lng: number,
  ) {
    return this.captainsService.captainUpdateLocation(
      req.user.uid,
      Number(lat),
      Number(lng),
    );
  }

  /** GET /captains/wallet */
  @Get('wallet')
  async wallet(@Req() req: any) {
    return this.captainsService.captainGetWallet(req.user.uid);
  }

  /** GET /captains/earnings-history */
  @Get('earnings-history')
  async earningsHistory(@Req() req: any) {
    return this.captainsService.captainEarningsHistory(req.user.uid);
  }

  /** GET /captains/order-history?page=&limit= */
  @Get('order-history')
  async orderHistory(
    @Req() req: any,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.captainsService.captainOrderHistory(
      req.user.uid,
      page ? parseInt(page) : 1,
      limit ? parseInt(limit) : 20,
    );
  }
}

// ==========================================
// CUSTOMER (Favorites + Public Profile)
// ==========================================
@Controller('captains')
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles(UserRole.CUSTOMER)
export class CustomerCaptainsController {
  constructor(private readonly captainsService: CaptainsService) {}

  /** POST /captains/favorites — { captainId } */
  @Post('favorites')
  async addFavorite(@Req() req: any, @Body('captainId') captainId: string) {
    return this.captainsService.customerAddFavorite(req.user.uid, captainId);
  }

  /** DELETE /captains/favorites/:captainId */
  @Delete('favorites/:captainId')
  async removeFavorite(
    @Req() req: any,
    @Param('captainId') captainId: string,
  ) {
    return this.captainsService.customerRemoveFavorite(
      req.user.uid,
      captainId,
    );
  }

  /** GET /captains/favorites */
  @Get('favorites')
  async listFavorites(@Req() req: any) {
    return this.captainsService.customerListFavorites(req.user.uid);
  }

  /** GET /captains/:id (public data only) */
  @Get(':id')
  async getCaptain(@Param('id') id: string) {
    return this.captainsService.publicGetCaptain(id);
  }
}

// ==========================================
// ADMIN
// ==========================================
@Controller('admin/captains')
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminCaptainsController {
  constructor(private readonly captainsService: CaptainsService) {}

  /** GET /admin/captains?status=&search= */
  @Get()
  async list(
    @Query('status') status?: string,
    @Query('search') search?: string,
  ) {
    return this.captainsService.adminList({ status, search });
  }

  /** GET /admin/captains/:id */
  @Get(':id')
  async getOne(@Param('id') id: string) {
    return this.captainsService.adminGetOne(id);
  }

  /** POST /admin/captains — { email, password, phone, name, vehicleType? } */
  @Post()
  async create(@Body() data: any) {
    return this.captainsService.adminCreateCaptain(data);
  }

  /** PATCH /admin/captains/:id/status — { status: "ACTIVE" | "SUSPENDED" | "PENDING" } */
  @Patch(':id/status')
  async updateStatus(
    @Param('id') id: string,
    @Body('status') status: string,
  ) {
    return this.captainsService.adminUpdateStatus(id, status);
  }

  /**
   * PATCH /admin/captains/:id/password
   * Body: { newPassword: "NewPass@123456" }
   * Requires: 6+ chars, letter + digit
   */
  @Patch(':id/password')
  async updatePassword(
    @Param('id') id: string,
    @Body('newPassword') newPassword: string,
  ) {
    return this.captainsService.updateCaptainPassword(id, newPassword);
  }
}
