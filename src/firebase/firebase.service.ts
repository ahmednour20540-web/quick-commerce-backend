import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import * as admin from 'firebase-admin';

@Injectable()
export class FirebaseService implements OnModuleInit {
  private readonly logger = new Logger(FirebaseService.name);

  onModuleInit() {
    if (admin.apps.length === 0) {
      try {
        const serviceAccountString = process.env.FIREBASE_SERVICE_ACCOUNT;
        
        if (!serviceAccountString) {
          this.logger.error('FIREBASE_SERVICE_ACCOUNT is missing in environment variables');
          return;
        }

        const serviceAccount = JSON.parse(serviceAccountString);
        
        admin.initializeApp({
          credential: admin.credential.cert(serviceAccount),
        });
        
        this.logger.log('Firebase Admin initialized successfully');
      } catch (error) {
        this.logger.error('Failed to initialize Firebase Admin', error);
      }
    }
  }

  auth(): admin.auth.Auth {
    return admin.auth();
  }

  messaging(): admin.messaging.Messaging {
    return admin.messaging();
  }
}
