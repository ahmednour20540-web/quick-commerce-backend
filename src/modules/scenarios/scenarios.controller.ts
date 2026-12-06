import { Controller, Get, Post, Body, Param } from '@nestjs/common';
import { ScenariosService } from './scenarios.service';
import { Prisma } from '@prisma/client';

@Controller('scenarios')
export class ScenariosController {
  constructor(private readonly scenariosService: ScenariosService) {}

  @Post()
  async create(@Body() data: Prisma.ScenarioCreateInput) {
    return this.scenariosService.create(data);
  }

  @Get()
  async findAll() {
    return this.scenariosService.findAll();
  }

  @Get(':slug')
  async findOne(@Param('slug') slug: string) {
    return this.scenariosService.findOneBySlug(slug);
  }
}
