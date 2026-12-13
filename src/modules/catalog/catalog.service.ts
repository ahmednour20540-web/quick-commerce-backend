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

      const originalFileName = `master_catalog/original_${Date.now()}_${file.originalname}`;
      const originalFile = bucket.file(originalFileName);
      
      await originalFile.save(file.buffer, {
        metadata: { contentType: file.mimetype },
      });

      const [originalUrl] = await originalFile.getSignedUrl({
        action: 'read',
        expires: '03-01-2500',
      });

      this.logger.log('Sending image to Remove.bg...');
      const formData = new FormData();
      const blob = new Blob([file.buffer], { type: file.mimetype });
      formData.append('image_file', blob, file.originalname);
      formData.append('size', 'auto');

      const removeBgResponse = await fetch('https://api.remove.bg/v1.0/removebg', {
        method: 'POST',
        headers: {
          'X-Api-Key': process.env.REMOVE_BG_API_KEY || '', 
        },
        body: formData,
      });

      if (!removeBgResponse.ok) {
        const errorData = await removeBgResponse.text();
        this.logger.error(`Remove.bg API Error: ${errorData}`);
        throw new InternalServerErrorException('Failed to remove background');
      }

      const processedBuffer = Buffer.from(await removeBgResponse.arrayBuffer());

      const processedFileName = `master_catalog/processed_${Date.now()}_${file.originalname}`;
      const processedFile = bucket.file(processedFileName);

      await processedFile.save(processedBuffer, {
        metadata: { contentType: 'image/png' }, 
      });

      const [processedUrl] = await processedFile.getSignedUrl({
        action: 'read',
        expires: '03-01-2500',
      });

      return {
        message: 'Images uploaded and processed successfully',
        originalUrl,
        processedUrl,
      };

    } catch (error) {
      this.logger.error(`Upload failed: ${error.message}`);
      throw new InternalServerErrorException('Failed to process and upload image');
    }
  }
}
