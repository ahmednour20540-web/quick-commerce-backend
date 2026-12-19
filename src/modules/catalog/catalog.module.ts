import { Module } from '@nestjs/common';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';

@Module({
  controllers: [CatalogController],
  providers: [CatalogService, FirebaseAuthGuard, RolesGuard],
})
export class CatalogModule {}
