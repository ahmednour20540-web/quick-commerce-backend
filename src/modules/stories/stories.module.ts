import { Module } from '@nestjs/common';
import {
  MerchantStoriesController,
  AdminStoriesController,
  PublicStoriesController,
} from './stories.controller';
import { StoriesService } from './stories.service';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';

@Module({
  controllers: [
    MerchantStoriesController,
    AdminStoriesController,
    PublicStoriesController,
  ],
  providers: [StoriesService, FirebaseAuthGuard, RolesGuard],
})
export class StoriesModule {}
