import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateProductDto) {
    const { scenarioIds, ...productData } = dto;

    return this.prisma.product.create({
      data: {
        ...productData,
        scenarios: scenarioIds
          ? { connect: scenarioIds.map((id) => ({ id })) }
          : undefined,
      },
      include: { scenarios: true },
    });
  }

  async findAllByStore(storeId: string) {
    return this.prisma.product.findMany({
      where: { storeId, isActive: true },
      include: { scenarios: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: { scenarios: true, store: true },
    });

    if (!product) {
      throw new NotFoundException(`Product with ID "${id}" not found`);
    }
    return product;
  }

  async update(id: string, dto: UpdateProductDto) {
    await this.findOne(id);

    const { scenarioIds, ...productData } = dto;

    return this.prisma.product.update({
      where: { id },
      data: {
        ...productData,
        scenarios: scenarioIds
          ? { set: scenarioIds.map((id) => ({ id })) }
          : undefined,
      },
      include: { scenarios: true },
    });
  }

  async remove(id: string) {
    await this.findOne(id);
    
    return this.prisma.product.update({
      where: { id },
      data: { isActive: false },
    });
  }
}
