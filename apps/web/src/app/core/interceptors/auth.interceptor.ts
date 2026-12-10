import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthStore } from '../services/auth.store';

const SKIP_REFRESH_PATHS = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/oauth/exchange'];

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(environment.apiBaseUrl)) {
    return next(req);
  }

  const store = inject(AuthStore);
  const token = store.accessToken();
  const authedReq = token
    ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
    : req;

  return next(authedReq).pipe(
    catchError((err: unknown) => {
      const shouldSkip = SKIP_REFRESH_PATHS.some((p) => req.url.includes(p));
      if (err instanceof HttpErrorResponse && err.status === 401 && !shouldSkip && token) {
        return from(store.refreshAccessToken()).pipe(
          switchMap((freshToken) => {
            if (!freshToken) {
              return throwError(() => err);
            }
            return next(req.clone({ setHeaders: { Authorization: `Bearer ${freshToken}` } }));
          }),
        );
      }
      return throwError(() => err);
    }),
  );
};
