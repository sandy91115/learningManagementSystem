import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  PERMISSIONS_META_KEY,
  STUDIO_ACCESS_META_KEY,
  type AuthenticatedRequest,
} from '../decorators';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requireStudio = this.reflector.getAllAndOverride<boolean>(STUDIO_ACCESS_META_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const required = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_META_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requireStudio && (!required || required.length === 0)) {
      return true;
    }

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = req.authUser;
    if (!user) {
      throw new ForbiddenException('Missing authenticated user context.');
    }

    if (user.role === 'admin') {
      return true;
    }

    if (requireStudio && !user.canAccessStudio) {
      throw new ForbiddenException('You do not have access to Admin Studio.');
    }

    if (required && required.length > 0) {
      const granted = new Set(user.effectivePermissions ?? []);
      const missing = required.filter((perm) => !granted.has(perm));
      if (missing.length > 0) {
        throw new ForbiddenException(`Missing required permission(s): ${missing.join(', ')}`);
      }
    }

    return true;
  }
}
