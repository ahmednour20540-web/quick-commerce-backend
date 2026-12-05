import {
  Injectable,
  BadRequestException,
  ConflictException,
  UnauthorizedException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { FirebaseService } from '../../../firebase/firebase.service';

export interface RegisterDto {
  firebaseIdToken: string;
  role?: UserRole;
  fullName?: string;
  phoneNumber?: string;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly firebaseService: FirebaseService,
  ) {}

  async register(dto: RegisterDto) {
    if (!dto?.firebaseIdToken) {
      throw new BadRequestException('firebaseIdToken is required');
    }

    let decoded: {
      uid: string;
      email?: string;
      phone_number?: string;
      name?: string;
    };
    try {
      decoded = await this.firebaseService.auth().verifyIdToken(dto.firebaseIdToken);
    } catch (error: any) {
      this.logger.warn(`Invalid Firebase token: ${error?.message}`);
      throw new UnauthorizedException('Invalid or expired Firebase token');
    }

    const firebaseUid = decoded.uid;

    const existing = await this.prisma.user.findUnique({
      where: { firebaseUid },
    });
    if (existing) {
      throw new ConflictException('User already registered');
    }

    const safeRole: UserRole =
      dto.role && dto.role !== UserRole.ADMIN ? dto.role : UserRole.CUSTOMER;

    try {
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
          await tx.captain.create({
            data: {
              userId: createdUser.id,
            },
          });
        }

        return createdUser;
      });

      this.logger.log(`New user registered: ${user.id} (${user.role})`);
      return this.sanitize(user);
    } catch (error: any) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Email or phone number already in use');
      }
      this.logger.error(`Register failed: ${error?.message}`);
      throw error;
    }
  }

  async getProfileByFirebaseUid(firebaseUid: string) {
    if (!firebaseUid) {
      throw new BadRequestException('firebaseUid is required');
    }

    const user = await this.prisma.user.findUnique({
      where: { firebaseUid },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return this.sanitize(user);
  }

  private sanitize(user: any) {
    if (!user) return user;
    const { ...safe } = user;
    return safe;
  }
}
