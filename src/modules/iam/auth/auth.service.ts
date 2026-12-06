import {
  Injectable,
  ConflictException,
  UnauthorizedException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { FirebaseService } from '../../../firebase/firebase.service';
import { RegisterDto } from './dto/register.dto';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly firebaseService: FirebaseService,
  ) {}

  async register(dto: RegisterDto) {
    try {
      const decoded = await this.firebaseService.auth().verifyIdToken(dto.firebaseIdToken);
      const firebaseUid = decoded.uid;

      const existing = await this.prisma.user.findUnique({ where: { firebaseUid } });
      if (existing) {
        throw new ConflictException('User already registered');
      }

      const safeRole: UserRole =
        dto.role && dto.role !== UserRole.ADMIN ? dto.role : UserRole.CUSTOMER;

      const user = await this.prisma.$transaction(async (tx) => {
        const createdUser = await tx.user.create({
          data: {
            firebaseUid,
            email: decoded.email ?? null,
            phoneNumber: dto.phoneNumber ?? decoded.phone_number ?? null,
            fullName: dto.fullName ?? decoded.name ?? null,
            role: safeRole,
          },
        });

        if (safeRole === UserRole.CAPTAIN) {
          await tx.captain.create({ data: { userId: createdUser.id } });
        }

        return createdUser;
      });

      return user;
    } catch (error: any) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Email or phone number already in use');
      }
      if (error instanceof UnauthorizedException) throw error;
      this.logger.error(`Register failed: ${error?.message}`);
      throw new UnauthorizedException('Invalid Firebase token');
    }
  }

  async getProfile(firebaseUid: string) {
    const user = await this.prisma.user.findUnique({
      where: { firebaseUid },
      include: { captain: true } // بنجيب بيانات الكابتن لو المستخدم كابتن
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return user;
  }
}
