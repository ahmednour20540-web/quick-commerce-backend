import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../../prisma/prisma.service';
import { ROLES_KEY } from '../decorators/roles.decorators';
import { UserRole } from '@prisma/client';

/**
 * RolesGuard - بيتأكد إن المستخدم عنده الدور المطلوب للمسار.
 * لازم يشتغل بعد FirebaseAuthGuard (لأنه بيعتمد على request.user.uid).
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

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

    // 4. نجيب بيانات المستخدم من الداتابيز (عشان نعرف الـ role)
    const user = await this.prisma.user.findUnique({
      where: { firebaseUid },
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

    return true;
  }
}
