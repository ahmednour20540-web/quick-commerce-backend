import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  Req,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { FavoritesService } from './favorites.service';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

@Controller('favorites')
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles(UserRole.CUSTOMER)
export class FavoritesController {
  constructor(private readonly favoritesService: FavoritesService) {}

  @Get()
  async list(@Req() req: any) {
    return this.favoritesService.list(req.user.uid);
  }

  @Post()
  async add(@Req() req: any, @Body('merchantId') merchantId: string) {
    return this.favoritesService.add(req.user.uid, merchantId);
  }

  @Delete(':merchantId')
  async remove(@Req() req: any, @Param('merchantId') merchantId: string) {
    return this.favoritesService.remove(req.user.uid, merchantId);
  }
}
