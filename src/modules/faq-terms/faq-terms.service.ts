import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class FaqTermsService {
  constructor(private readonly prisma: PrismaService) {}

  // ==================== FAQ ====================

  async publicFaqs() {
    return this.prisma.faq.findMany({
      where: { isActive: true },
      orderBy: { id: 'asc' },
    });
  }

  async adminFaqs() {
    return this.prisma.faq.findMany({
      orderBy: { id: 'asc' },
    });
  }

  async adminCreateFaq(data: { question: string; answer: string; isActive?: boolean }) {
    if (!data?.question || !String(data.question).trim()) {
      throw new BadRequestException('question is required');
    }
    if (!data?.answer || !String(data.answer).trim()) {
      throw new BadRequestException('answer is required');
    }

    return this.prisma.faq.create({
      data: {
        question: String(data.question).trim(),
        answer: String(data.answer).trim(),
        isActive: data.isActive ?? true,
      },
    });
  }

  private async getFaqOrThrow(id: string) {
    if (!UUID_REGEX.test(id)) {
      throw new NotFoundException('FAQ not found');
    }
    const faq = await this.prisma.faq.findUnique({ where: { id } });
    if (!faq) throw new NotFoundException('FAQ not found');
    return faq;
  }

  async adminUpdateFaq(
    id: string,
    data: { question?: string; answer?: string; isActive?: boolean },
  ) {
    await this.getFaqOrThrow(id);
    const updateData: any = {};

    if (data.question !== undefined) {
      if (!String(data.question).trim()) {
        throw new BadRequestException('question cannot be empty');
      }
      updateData.question = String(data.question).trim();
    }
    if (data.answer !== undefined) {
      if (!String(data.answer).trim()) {
        throw new BadRequestException('answer cannot be empty');
      }
      updateData.answer = String(data.answer).trim();
    }
    if (data.isActive !== undefined) {
      updateData.isActive = Boolean(data.isActive);
    }

    return this.prisma.faq.update({
      where: { id },
      data: updateData,
    });
  }

  async adminDeleteFaq(id: string) {
    await this.getFaqOrThrow(id);
    await this.prisma.faq.delete({ where: { id } });
    return { message: 'FAQ deleted successfully' };
  }

  // ==================== TERMS ====================

  async publicTerms() {
    return this.prisma.terms.findMany({
      where: { isActive: true },
      orderBy: { id: 'asc' },
    });
  }

  async adminTerms() {
    return this.prisma.terms.findMany({
      orderBy: { id: 'asc' },
    });
  }

  async adminCreateTerms(data: { title: string; content: string; isActive?: boolean }) {
    if (!data?.title || !String(data.title).trim()) {
      throw new BadRequestException('title is required');
    }
    if (!data?.content || !String(data.content).trim()) {
      throw new BadRequestException('content is required');
    }

    return this.prisma.terms.create({
      data: {
        title: String(data.title).trim(),
        content: String(data.content).trim(),
        isActive: data.isActive ?? true,
      },
    });
  }

  private async getTermsOrThrow(id: string) {
    if (!UUID_REGEX.test(id)) {
      throw new NotFoundException('Terms not found');
    }
    const terms = await this.prisma.terms.findUnique({ where: { id } });
    if (!terms) throw new NotFoundException('Terms not found');
    return terms;
  }

  async adminUpdateTerms(
    id: string,
    data: { title?: string; content?: string; isActive?: boolean },
  ) {
    await this.getTermsOrThrow(id);
    const updateData: any = {};

    if (data.title !== undefined) {
      if (!String(data.title).trim()) {
        throw new BadRequestException('title cannot be empty');
      }
      updateData.title = String(data.title).trim();
    }
    if (data.content !== undefined) {
      if (!String(data.content).trim()) {
        throw new BadRequestException('content cannot be empty');
      }
      updateData.content = String(data.content).trim();
    }
    if (data.isActive !== undefined) {
      updateData.isActive = Boolean(data.isActive);
    }

    return this.prisma.terms.update({
      where: { id },
      data: updateData,
    });
  }

  async adminDeleteTerms(id: string) {
    await this.getTermsOrThrow(id);
    await this.prisma.terms.delete({ where: { id } });
    return { message: 'Terms deleted successfully' };
  }
}
