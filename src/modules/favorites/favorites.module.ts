import { Module } from '@nestjs/common';
import { FavoritesController } from './favorites.controller';
import { FavoritesService } from './favorites.service';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';

@Module({
  controllers: [FavoritesController],
  providers: [FavoritesService, FirebaseAuthGuard, RolesGuard],
})
export class FavoritesModule {}
