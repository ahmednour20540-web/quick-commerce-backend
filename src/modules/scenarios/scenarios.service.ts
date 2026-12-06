import { Injectable, ConflictException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { Prisma } from '@prisma/client';

@Injectable()
export class ScenariosService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * إنشاء تصنيف جديد (مثلاً: فطار، ليلة فيلم، إلخ)
   */
  async create(data: Prisma.ScenarioCreateInput) {
    try {
      return await this.prisma.scenario.create({
        data,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Scenario name or slug already exists');
      }
      throw error;
    }
  }

  /**
   * جلب كل التصنيفات المتاحة
   */
  async findAll() {
    return this.prisma.scenario.findMany({
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * جلب تصنيف واحد بالـ slug (مثلاً: /scenarios/breakfast)
   */
  async findOneBySlug(slug: string) {
    const scenario = await this.prisma.scenario.findUnique({
      where: { slug },
    });

    if (!scenario) {
      throw new NotFoundException(`Scenario with slug "${slug}" not found`);
    }

    return scenario;
  }
}
