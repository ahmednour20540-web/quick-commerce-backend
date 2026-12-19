import { Module } from '@nestjs/common';
import { CategoriesController } from './categories.controller';
import { CategoriesService } from './categories.service';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';

@Module({
  controllers: [CategoriesController],
  providers: [CategoriesService, FirebaseAuthGuard, RolesGuard],
})
export class CategoriesModule {}
