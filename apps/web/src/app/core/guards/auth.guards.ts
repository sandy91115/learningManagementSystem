import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthStore } from '../services/auth.store';

export const authGuard: CanActivateFn = (_route, state) => {
  const store = inject(AuthStore);
  if (store.isAuthenticated()) return true;
  return inject(Router).createUrlTree(['/login'], { queryParams: { returnTo: state.url } });
};

export const guestGuard: CanActivateFn = () => {
  const store = inject(AuthStore);
  if (!store.isAuthenticated()) return true;
  return inject(Router).createUrlTree([store.canAccessStudio() ? '/admin' : '/my-learning']);
};

export const studioGuard: CanActivateFn = () => {
  const store = inject(AuthStore);
  const router = inject(Router);
  if (!store.isAuthenticated()) return router.createUrlTree(['/login']);
  if (!store.canAccessStudio()) return router.createUrlTree(['/my-learning']);
  return true;
};

export function permissionGuard(permission: string): CanActivateFn {
  return () => {
    const store = inject(AuthStore);
    if (store.hasPermission(permission)) return true;
    return inject(Router).createUrlTree(['/admin']);
  };
}

export function extractApiError(err: unknown, fallback = 'Something went wrong.'): string {
  const errorObj = (err as { error?: { message?: string | string[] }; message?: string })?.error;
  if (Array.isArray(errorObj?.message)) return errorObj.message.join(' ');
  if (typeof errorObj?.message === 'string' && errorObj.message.trim()) return errorObj.message;
  return fallback;
}
