import { Module } from '@nestjs/common';
import {
  FaqController,
  AdminFaqController,
  TermsController,
  AdminTermsController,
} from './faq-terms.controller';
import { FaqTermsService } from './faq-terms.service';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';

@Module({
  controllers: [
    FaqController,
    AdminFaqController,
    TermsController,
    AdminTermsController,
  ],
  providers: [FaqTermsService, FirebaseAuthGuard, RolesGuard],
})
export class FaqTermsModule {}
