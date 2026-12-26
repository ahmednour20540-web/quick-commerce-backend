import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../../prisma/prisma.service';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { AdminRole, UserRole } from '@prisma/client';

/**
 * RolesGuard - بيتأكد إن المستخدم عنده الدور المطلوب للمسار.
 * لازم يشتغل بعد FirebaseAuthGuard (لأنه بيعتمد على request.user.uid).
 *
 * M16: RBAC differentiated per AdminRole (defense-in-depth).
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  private getAllowedAdminRolesForPath(path: string): AdminRole[] | null {
    const clean = path.split('?')[0];
    const parts = clean.split('/').filter(Boolean);
    const adminIdx = parts.indexOf('admin');
    if (adminIdx === -1) return null;

    const next = parts[adminIdx + 1];
    if (!next) return null;

    switch (next) {
      case 'admins':
        return [AdminRole.SUPER_ADMIN];

      case 'finance':
      case 'reports':
        return [AdminRole.FINANCE, AdminRole.SUPER_ADMIN];

      case 'disputes':
        return [
          AdminRole.OPERATIONS,
          AdminRole.SUPPORT,
          AdminRole.SUPER_ADMIN,
        ];

      case 'operations':
      case 'orders':
      case 'stores':
      case 'captains':
      case 'stories':
      case 'store-products':
      case 'master-categories':
      case 'sub-categories':
      case 'zones':
      case 'partner-requests':
      case 'banners':
        return [AdminRole.OPERATIONS, AdminRole.SUPER_ADMIN];

      case 'promo-codes':
        return [
          AdminRole.OPERATIONS,
          AdminRole.FINANCE,
          AdminRole.SUPER_ADMIN,
        ];

      case 'faq':
      case 'terms':
        return [
          AdminRole.SUPPORT,
          AdminRole.OPERATIONS,
          AdminRole.SUPER_ADMIN,
        ];

      case 'notifications':
        return [
          AdminRole.OPERATIONS,
          AdminRole.SUPPORT,
          AdminRole.SUPER_ADMIN,
        ];

      default:
        return null;
    }
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // 1. نجيب الأدوار المطلوبة من الـ @Roles(...) decorator
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    // 2. لو مفيش أدوار محددة للمسار، نسمح بالمرور
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    // 3. نجيب المستخدم من الـ request (الـ FirebaseAuthGuard حط فيه الـ decoded token)
    const request = context.switchToHttp().getRequest();
    const firebaseUid = request.user?.uid;

    if (!firebaseUid) {
      throw new ForbiddenException('User not authenticated');
    }

    // 4. نجيب بيانات المستخدم من الداتابيز (عشان نعرف الـ role + adminRole)
    const user = await this.prisma.user.findUnique({
      where: { firebaseUid },
      include: { admin: true },
    });

    if (!user) {
      throw new ForbiddenException('User not found in database');
    }

    // 5. لو المستخدم موقوف إدارياً (isSuspended)، نرفض
    if (user.isSuspended) {
      throw new ForbiddenException('Your account has been suspended');
    }

    // 6. نتحقق إن دور المستخدم ضمن الأدوار المطلوبة
    const hasRole = requiredRoles.includes(user.role);
    if (!hasRole) {
      throw new ForbiddenException(
        `Access denied. Required roles: ${requiredRoles.join(', ')}`,
      );
    }

    // 7. M16: RBAC differentiated per AdminRole (للمسارات /admin/*)
    if (user.role === UserRole.ADMIN) {
      if (!user.admin) {
        throw new ForbiddenException('Admin profile not found');
      }

      const path = request.originalUrl || request.url || '';
      const allowedAdminRoles = this.getAllowedAdminRolesForPath(path);

      if (
        allowedAdminRoles &&
        !allowedAdminRoles.includes(user.admin.adminRole)
      ) {
        throw new ForbiddenException(
          `Access denied for admin role: ${user.admin.adminRole}`,
        );
      }
    }

    return true;
  }
}
