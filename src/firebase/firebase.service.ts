import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import * as admin from 'firebase-admin';

@Injectable()
export class FirebaseService implements OnModuleInit {
  private readonly logger = new Logger(FirebaseService.name);
  public app: admin.app.App;

  onModuleInit() {
    if (admin.apps.length === 0) {
      try {
        const serviceAccountString = process.env.FIREBASE_SERVICE_ACCOUNT;
        
        if (!serviceAccountString) {
          this.logger.error('FIREBASE_SERVICE_ACCOUNT is missing in environment variables');
          return;
        }

        const serviceAccount = JSON.parse(serviceAccountString);
        
        this.app = admin.initializeApp({
          credential: admin.credential.cert(serviceAccount),
          storageBucket: process.env.FIREBASE_STORAGE_BUCKET,
        });
        
        this.logger.log('Firebase Admin initialized successfully');
      } catch (error) {
        this.logger.error('Failed to initialize Firebase Admin', error);
      }
    } else {
      this.app = admin.app();
    }
  }

  auth(): admin.auth.Auth {
    return admin.auth(this.app);
  }

  messaging(): admin.messaging.Messaging {
    return admin.messaging(this.app);
  }

  storage(): admin.storage.Storage {
    return admin.storage(this.app);
  }
}
