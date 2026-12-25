import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { FinanceService } from './finance.service';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

@Controller('admin/finance')
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class FinanceController {
  constructor(private readonly financeService: FinanceService) {}

  // ==================== COMMISSIONS ====================

  @Get('commissions')
  async getMerchantCommissions() {
    return this.financeService.getMerchantCommissions();
  }

  @Put('commissions')
  async updateMerchantCommission(
    @Body() body: { merchantId: string; commissionRate: number },
  ) {
    return this.financeService.updateMerchantCommission(
      body.merchantId,
      body.commissionRate,
    );
  }

  @Get('category-commissions')
  async getCategoryCommissions(@Query('merchantId') merchantId?: string) {
    return this.financeService.getCategoryCommissions(merchantId);
  }

  @Put('category-commissions')
  async setCategoryCommission(
    @Body()
    body: {
      merchantId: string;
      subCategoryId: string;
      percentage: number;
    },
  ) {
    return this.financeService.setCategoryCommission(
      body.merchantId,
      body.subCategoryId,
      body.percentage,
    );
  }

  // ==================== PAYOUTS ====================

  @Get('payouts')
  async listPayouts(@Query('status') status?: string) {
    return this.financeService.listPayouts(status);
  }

  @Post('payouts')
  async createPayout(
    @Req() req: any,
    @Body() body: { merchantId: string; amount: number; notes?: string },
  ) {
    return this.financeService.createPayout(req.user.uid, body);
  }

  @Patch('payouts/:id/settle')
  async settlePayout(@Req() req: any, @Param('id') id: string) {
    return this.financeService.settlePayout(req.user.uid, id);
  }

  // ==================== CAPTAIN SETTLEMENTS ====================

  @Get('captains-balance')
  async captainsBalance() {
    return this.financeService.captainsBalance();
  }

  @Post('captains/:id/settle')
  async settleCaptain(
    @Req() req: any,
    @Param('id') id: string,
    @Body() body: { amountCollected: number; notes?: string },
  ) {
    return this.financeService.settleCaptain(
      req.user.uid,
      id,
      body.amountCollected,
      body.notes,
    );
  }

  // ==================== REPORTS ====================

  @Get('/reports/overview')
  async reportsOverview() {
    return this.financeService.reportsOverview();
  }

  @Get('/reports/top-merchants')
  async topMerchants(@Query('limit') limit?: string) {
    return this.financeService.topMerchants(
      limit ? parseInt(limit, 10) : 10,
    );
  }

  @Get('/reports/top-captains')
  async topCaptains(@Query('limit') limit?: string) {
    return this.financeService.topCaptains(
      limit ? parseInt(limit, 10) : 10,
    );
  }
}
