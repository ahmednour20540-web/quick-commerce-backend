import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { FaqTermsService } from './faq-terms.service';
import { FirebaseAuthGuard } from '../../common/guards/firebase-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

@Controller('faq')
export class FaqController {
  constructor(private readonly faqTermsService: FaqTermsService) {}

  @Get()
  async list() {
    return this.faqTermsService.publicFaqs();
  }
}

@Controller('admin/faq')
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminFaqController {
  constructor(private readonly faqTermsService: FaqTermsService) {}

  @Get()
  async list() {
    return this.faqTermsService.adminFaqs();
  }

  @Post()
  async create(
    @Body() body: { question: string; answer: string; isActive?: boolean },
  ) {
    return this.faqTermsService.adminCreateFaq(body);
  }

  @Put(':id')
  async update(
    @Param('id') id: string,
    @Body() body: { question?: string; answer?: string; isActive?: boolean },
  ) {
    return this.faqTermsService.adminUpdateFaq(id, body);
  }

  @Delete(':id')
  async delete(@Param('id') id: string) {
    return this.faqTermsService.adminDeleteFaq(id);
  }
}

@Controller('terms')
export class TermsController {
  constructor(private readonly faqTermsService: FaqTermsService) {}

  @Get()
  async list() {
    return this.faqTermsService.publicTerms();
  }
}

@Controller('admin/terms')
@UseGuards(FirebaseAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminTermsController {
  constructor(private readonly faqTermsService: FaqTermsService) {}

  @Get()
  async list() {
    return this.faqTermsService.adminTerms();
  }

  @Post()
  async create(
    @Body() body: { title: string; content: string; isActive?: boolean },
  ) {
    return this.faqTermsService.adminCreateTerms(body);
  }

  @Put(':id')
  async update(
    @Param('id') id: string,
    @Body() body: { title?: string; content?: string; isActive?: boolean },
  ) {
    return this.faqTermsService.adminUpdateTerms(id, body);
  }

  @Delete(':id')
  async delete(@Param('id') id: string) {
    return this.faqTermsService.adminDeleteTerms(id);
  }
}
