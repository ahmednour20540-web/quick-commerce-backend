import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { AdminRole, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { FirebaseService } from '../../firebase/firebase.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PASSWORD_REGEX = /^(?=.*[A-Za-z])(?=.*\d).{6,}$/;

@Injectable()
export class AdminsService {
  private readonly logger = new Logger(AdminsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly firebaseService: FirebaseService,
  ) {}

  private translateFirebaseError(error: any): string {
    const code = error?.code || error?.errorInfo?.code || '';
    const msg = error?.message || '';
    if (code.includes('email-already-exists') || msg.includes('email-already-exists')) {
      return 'البريد الإلكتروني مسجل بالفعل';
    }
    if (code.includes('invalid-email') || msg.includes('invalid-email')) {
      return 'البريد الإلكتروني غير صالح';
    }
    if (code.includes('weak-password') || msg.includes('weak-password')) {
      return 'كلمة المرور ضعيفة (6 أحرف على الأقل وتحتوي على حرف ورقم)';
    }
    if (code.includes('user-not-found') || msg.includes('user-not-found')) {
      return 'المستخدم غير موجود في نظام المصادقة';
    }
    return 'حدث خطأ في نظام المصادقة';
  }

  private async getSuperAdminByUid(uid: string) {
    const user = await this.prisma.user.findUnique({
      where: { firebaseUid: uid },
      include: { admin: true },
    });
    if (!user?.admin) {
      throw new ForbiddenException('Admin account not found');
    }
    if (user.isSuspended) {
      throw new ForbiddenException('Your account has been suspended');
    }
    if (user.admin.adminRole !== AdminRole.SUPER_ADMIN) {
      throw new ForbiddenException('Only SUPER_ADMIN can manage admins');
    }
    return user.admin;
  }

  async list(uid: string) {
    await this.getSuperAdminByUid(uid);

    const admins = await this.prisma.admin.findMany({
      include: {
        user: {
          select: {
            id: true,
            firebaseUid: true,
            name: true,
            phone: true,
            email: true,
            role: true,
            isSuspended: true,
            createdAt: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return admins.map((a) => ({
      id: a.id,
      adminRole: a.adminRole,
      createdAt: a.createdAt,
      userId: a.userId,
      name: a.user.name,
      phone: a.user.phone,
      email: a.user.email,
      isSuspended: a.user.isSuspended,
    }));
  }

  async create(
    uid: string,
    data: {
      name: string;
      phone: string;
      email: string;
      password: string;
      adminRole?: AdminRole;
    },
  ) {
    const superAdmin = await this.getSuperAdminByUid(uid);

    if (!data?.name || !String(data.name).trim()) {
      throw new BadRequestException('name is required');
    }
    if (!data?.phone || !String(data.phone).trim()) {
      throw new BadRequestException('phone is required');
    }
    if (!data?.email || !String(data.email).trim()) {
      throw new BadRequestException('email is required');
    }
    if (!data?.password || !PASSWORD_REGEX.test(String(data.password))) {
      throw new BadRequestException(
        'كلمة المرور يجب أن تكون 6 أحرف على الأقل وتحتوي على حرف ورقم',
      );
    }

    const adminRole = (data.adminRole || AdminRole.OPERATIONS) as AdminRole;
    if (!Object.values(AdminRole).includes(adminRole)) {
      throw new BadRequestException('Invalid adminRole');
    }

    const email = String(data.email).trim().toLowerCase();
    const phone = String(data.phone).trim();
    const name = String(data.name).trim();

    const existingUser = await this.prisma.user.findFirst({
      where: { OR: [{ email }, { phone }] },
    });
    if (existingUser) {
      throw new ConflictException('Email or phone already in use');
    }

    let firebaseUser: any;
    try {
      firebaseUser = await this.firebaseService.auth().createUser({
        email,
        password: String(data.password),
        displayName: name,
        phoneNumber: phone.startsWith('+') ? phone : `+20${phone.replace(/^0/, '')}`,
      });
    } catch (error: any) {
      // Retry without phoneNumber if phone format invalid in Firebase
      const code = error?.code || error?.errorInfo?.code || '';
      if (code.includes('invalid-phone-number') || code.includes('phone-number')) {
        try {
          firebaseUser = await this.firebaseService.auth().createUser({
            email,
            password: String(data.password),
            displayName: name,
          });
        } catch (retryErr: any) {
          throw new BadRequestException(this.translateFirebaseError(retryErr));
        }
      } else {
        throw new BadRequestException(this.translateFirebaseError(error));
      }
    }

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            firebaseUid: firebaseUser.uid,
            name,
            phone,
            email,
            role: UserRole.ADMIN,
          },
        });

        const admin = await tx.admin.create({
          data: {
            userId: user.id,
            adminRole,
          },
          include: {
            user: {
              select: {
                id: true,
                firebaseUid: true,
                name: true,
                phone: true,
                email: true,
                role: true,
                isSuspended: true,
              },
            },
          },
        });

        await tx.auditLog.create({
          data: {
            adminId: superAdmin.id,
            action: 'CREATE_ADMIN',
            entityType: 'Admin',
            entityId: admin.id,
            details: { email, adminRole },
          },
        });

        return admin;
      });

      return {
        id: created.id,
        adminRole: created.adminRole,
        userId: created.userId,
        name: created.user.name,
        phone: created.user.phone,
        email: created.user.email,
      };
    } catch (error: any) {
      // Rollback Firebase user if DB fails
      try {
        await this.firebaseService.auth().deleteUser(firebaseUser.uid);
      } catch (rollbackErr: any) {
        this.logger.error(`Firebase rollback failed: ${rollbackErr.message}`);
      }
      if (error.code === 'P2002') {
        throw new ConflictException('Email or phone already in use');
      }
      throw error;
    }
  }

  private async getAdminOrThrow(id: string) {
    if (!UUID_REGEX.test(id)) {
      throw new NotFoundException('Admin not found');
    }
    const admin = await this.prisma.admin.findUnique({
      where: { id },
      include: { user: true },
    });
    if (!admin) throw new NotFoundException('Admin not found');
    return admin;
  }

  async update(
    uid: string,
    id: string,
    data: {
      name?: string;
      phone?: string;
      email?: string;
      adminRole?: AdminRole;
      password?: string;
    },
  ) {
    const superAdmin = await this.getSuperAdminByUid(uid);
    const admin = await this.getAdminOrThrow(id);

    const updateUser: any = {};
    const updateAdmin: any = {};
    const firebaseUpdates: any = {};

    if (data.name !== undefined) {
      if (!String(data.name).trim()) {
        throw new BadRequestException('name cannot be empty');
      }
      updateUser.name = String(data.name).trim();
      firebaseUpdates.displayName = updateUser.name;
    }

    if (data.phone !== undefined) {
      if (!String(data.phone).trim()) {
        throw new BadRequestException('phone cannot be empty');
      }
      updateUser.phone = String(data.phone).trim();
    }

    if (data.email !== undefined) {
      if (!String(data.email).trim()) {
        throw new BadRequestException('email cannot be empty');
      }
      updateUser.email = String(data.email).trim().toLowerCase();
      firebaseUpdates.email = updateUser.email;
    }

    if (data.password !== undefined) {
      if (!PASSWORD_REGEX.test(String(data.password))) {
        throw new BadRequestException(
          'كلمة المرور يجب أن تكون 6 أحرف على الأقل وتحتوي على حرف ورقم',
        );
      }
      firebaseUpdates.password = String(data.password);
    }

    if (data.adminRole !== undefined) {
      if (!Object.values(AdminRole).includes(data.adminRole)) {
        throw new BadRequestException('Invalid adminRole');
      }
      if (
        admin.id === superAdmin.id &&
        data.adminRole !== AdminRole.SUPER_ADMIN
      ) {
        throw new BadRequestException('Cannot demote your own SUPER_ADMIN role');
      }
      updateAdmin.adminRole = data.adminRole;
    }

    if (Object.keys(firebaseUpdates).length > 0) {
      try {
        await this.firebaseService.auth().updateUser(admin.user.firebaseUid, firebaseUpdates);
        if (data.password) {
          await this.firebaseService.auth().revokeRefreshTokens(admin.user.firebaseUid);
        }
      } catch (error: any) {
        throw new BadRequestException(this.translateFirebaseError(error));
      }
    }

    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        if (Object.keys(updateUser).length > 0) {
          await tx.user.update({
            where: { id: admin.userId },
            data: updateUser,
          });
        }
        const result = Object.keys(updateAdmin).length > 0
          ? await tx.admin.update({
              where: { id },
              data: updateAdmin,
              include: { user: true },
            })
          : await tx.admin.findUnique({
              where: { id },
              include: { user: true },
            });

        await tx.auditLog.create({
          data: {
            adminId: superAdmin.id,
            action: 'UPDATE_ADMIN',
            entityType: 'Admin',
            entityId: id,
            details: { ...updateUser, ...updateAdmin },
          },
        });

        return result!;
      });

      return {
        id: updated.id,
        adminRole: updated.adminRole,
        userId: updated.userId,
        name: updated.user.name,
        phone: updated.user.phone,
        email: updated.user.email,
        isSuspended: updated.user.isSuspended,
      };
    } catch (error: any) {
      if (error.code === 'P2002') {
        throw new ConflictException('Email or phone already in use');
      }
      throw error;
    }
  }

  async updateStatus(
    uid: string,
    id: string,
    isSuspended: boolean,
  ) {
    const superAdmin = await this.getSuperAdminByUid(uid);
    const admin = await this.getAdminOrThrow(id);

    if (admin.id === superAdmin.id && isSuspended) {
      throw new BadRequestException('Cannot suspend your own account');
    }
    if (typeof isSuspended !== 'boolean') {
      throw new BadRequestException('isSuspended boolean is required');
    }

    try {
      await this.firebaseService
        .auth()
        .updateUser(admin.user.firebaseUid, { disabled: isSuspended });
      if (isSuspended) {
        await this.firebaseService
          .auth()
          .revokeRefreshTokens(admin.user.firebaseUid);
      }
    } catch (error: any) {
      throw new BadRequestException(this.translateFirebaseError(error));
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: admin.userId },
        data: { isSuspended },
        include: { admin: true },
      });

      await tx.auditLog.create({
        data: {
          adminId: superAdmin.id,
          action: isSuspended ? 'SUSPEND_ADMIN' : 'ACTIVATE_ADMIN',
          entityType: 'Admin',
          entityId: id,
          details: { isSuspended },
        },
      });

      return user;
    });

    return {
      id: updated.admin?.id,
      userId: updated.id,
      email: updated.email,
      isSuspended: updated.isSuspended,
      message: isSuspended ? 'Admin suspended successfully' : 'Admin activated successfully',
    };
  }
}
