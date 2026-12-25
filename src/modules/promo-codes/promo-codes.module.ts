import { Module } from '@nestjs/common';
import { PromoCodesController } from './promo-codes.controller';
import { PromoCodesService } from './promo-codes.service';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';

@Module({
  controllers: [PromoCodesController],
  providers: [PromoCodesService, FirebaseAuthGuard, RolesGuard],
  exports: [PromoCodesService],
})
export class PromoCodesModule {}
