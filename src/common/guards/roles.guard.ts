import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Logger,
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
 * Fix: Detailed logging on denials for fast diagnosis (uid, role, isSuspended, adminRole, path, reason).
 */
@Injectable()
export class RolesGuard implements CanActivate {
  private readonly logger = new Logger(RolesGuard.name);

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
    const path = request.originalUrl || request.url || 'unknown';
    const method = request.method || 'UNKNOWN';

    if (!firebaseUid) {
      this.logger.warn(
        `DENY [NO_UID] ${method} ${path} | reason=missing_firebase_uid`,
      );
      throw new ForbiddenException('User not authenticated');
    }

    // 4. نجيب بيانات المستخدم من الداتابيز (عشان نعرف الـ role + adminRole)
    const user = await this.prisma.user.findUnique({
      where: { firebaseUid },
      include: { admin: true },
    });

    if (!user) {
      this.logger.warn(
        `DENY [NO_USER] ${method} ${path} | uid=${firebaseUid} | reason=user_not_in_db`,
      );
      throw new ForbiddenException('User not found in database');
    }

    // 5. لو المستخدم موقوف إدارياً (isSuspended)، نرفض
    if (user.isSuspended) {
      this.logger.warn(
        `DENY [SUSPENDED] ${method} ${path} | uid=${firebaseUid} | userId=${user.id} | role=${user.role} | isSuspended=${user.isSuspended} | reason=account_suspended`,
      );
      throw new ForbiddenException('Your account has been suspended');
    }

    // 6. نتحقق إن دور المستخدم ضمن الأدوار المطلوبة
    const hasRole = requiredRoles.includes(user.role);
    if (!hasRole) {
      this.logger.warn(
        `DENY [WRONG_ROLE] ${method} ${path} | uid=${firebaseUid} | userId=${user.id} | role=${user.role} | required=${requiredRoles.join(',')} | isSuspended=${user.isSuspended} | reason=role_mismatch`,
      );
      throw new ForbiddenException(
        `Access denied. Required roles: ${requiredRoles.join(', ')}`,
      );
    }

    // 7. M16: RBAC differentiated per AdminRole (للمسارات /admin/*)
    if (user.role === UserRole.ADMIN) {
      if (!user.admin) {
        this.logger.warn(
          `DENY [NO_ADMIN_PROFILE] ${method} ${path} | uid=${firebaseUid} | userId=${user.id} | role=${user.role} | reason=admin_profile_missing`,
        );
        throw new ForbiddenException('Admin profile not found');
      }

      const allowedAdminRoles = this.getAllowedAdminRolesForPath(path);

      if (
        allowedAdminRoles &&
        !allowedAdminRoles.includes(user.admin.adminRole)
      ) {
        this.logger.warn(
          `DENY [ADMIN_ROLE] ${method} ${path} | uid=${firebaseUid} | userId=${user.id} | adminRole=${user.admin.adminRole} | allowed=${allowedAdminRoles.join(',')} | reason=admin_role_not_allowed`,
        );
        throw new ForbiddenException(
          `Access denied for admin role: ${user.admin.adminRole}`,
        );
      }
    }

    // 8. All checks passed
    this.logger.log(
      `ALLOW ${method} ${path} | uid=${firebaseUid} | userId=${user.id} | role=${user.role}${user.admin ? ` | adminRole=${user.admin.adminRole}` : ''}`,
    );

    return true;
  }
}
