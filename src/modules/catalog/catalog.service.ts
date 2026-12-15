// ... (باقي الكود زي ما هو)

  async uploadCatalogImage(file: any) {
    if (!file) throw new BadRequestException('No image file provided');

    try {
      // 1. رفع الصورة الأصلية مع تجهيز نسخة "معدلة" فوراً
      const originalResult: any = await new Promise((resolve, reject) => {
        const uploadStream = cloudinary.uploader.upload_stream(
          {
            folder: 'master_catalog/original',
            eager: [
              { effect: 'background_removal' } // ← ده اللي هيجهز الصورة المعدلة على طول
            ],
          },
          (error, result) => (error ? reject(error) : resolve(result)),
        );
        uploadStream.end(file.buffer);
      });

      // 2. رابط الصورة الأصلية
      const originalUrl = originalResult.secure_url;

      // 3. رابط الصورة المعدلة (هيكون جاهز فوراً بعد الرفع)
      // بناخد الـ public_id ونبني عليه رابط التحويل
      const processedUrl = cloudinary.url(originalResult.public_id, {
        effect: 'background_removal',
        type: 'upload',
        resource_type: 'image',
      });

      return {
        message: 'Image uploaded successfully',
        originalUrl: originalUrl,
        processedUrl: processedUrl,
      };
    } catch (error) {
      this.logger.error(`Upload failed: ${error.message}`);
      throw new InternalServerErrorException('Failed to upload image to Cloudinary');
    }
  }
