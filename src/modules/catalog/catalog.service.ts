import { Injectable, BadRequestException, InternalServerErrorException, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { FirebaseService } from '../../firebase/firebase.service';
import * as admin from 'firebase-admin';

@Injectable()
export class CatalogService {
  private readonly logger = new Logger(CatalogService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly firebaseService: FirebaseService,
  ) {}

  async uploadCatalogImage(file: any) {
    if (!file) {
      throw new BadRequestException('No image file provided');
    }

    try {
      const bucket = admin.storage(this.firebaseService.app).bucket();

      // رفع الصورة الخام على Firebase
      const originalFileName = `master_catalog/original_${Date.now()}_${file.originalname}`;
      const originalFile = bucket.file(originalFileName);
      
      await originalFile.save(file.buffer, {
        metadata: { contentType: file.mimetype },
      });

      const [originalUrl] = await originalFile.getSignedUrl({
        action: 'read',
        expires: '03-01-2500',
      });

      // دلوقتي إحنا بنستخدم الصورة الأصلية كصورة معالجة مؤقتاً
      // لما نجهز التطبيقات، هنا هنحط كود إزالة الخلفية
      const processedUrl = originalUrl;

      return {
        message: 'Image uploaded successfully (Background removal skipped for now)',
        originalUrl,
        processedUrl,
      };

    } catch (error) {
      this.logger.error(`Upload failed: ${error.message}`);
      throw new InternalServerErrorException('Failed to upload image');
    }
  }
}
