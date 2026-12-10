import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import type {
  AuthTokensResponse,
  OAuthProviderStatus,
  TokenDispatchResponse,
  UserDto,
} from '../models/auth.models';

interface PersistedSession {
  accessToken: string;
  refreshToken: string;
  sessionId: string;
  user: UserDto;
}

const STORAGE_KEY = 'lokshala.auth.v1';
const THEME_KEY = 'lokshala.theme.v1';

@Injectable({ providedIn: 'root' })
export class AuthStore {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly baseUrl = environment.apiBaseUrl;

  private readonly state = signal<PersistedSession | null>(this.readStorage());
  private refreshPromise: Promise<string | null> | null = null;

  readonly user = computed(() => this.state()?.user ?? null);
  readonly accessToken = computed(() => this.state()?.accessToken ?? '');
  readonly sessionId = computed(() => this.state()?.sessionId ?? '');
  readonly isAuthenticated = computed(() => Boolean(this.state()?.accessToken));
  readonly canAccessStudio = computed(() => Boolean(this.state()?.user?.canAccessStudio));
  readonly darkMode = signal<boolean>(this.initTheme());

  hasPermission(permission: string): boolean {
    const current = this.user();
    if (!current) return false;
    if (current.role === 'admin') return true;
    return current.effectivePermissions.includes(permission);
  }

  toggleDarkMode(): void {
    const next = !this.darkMode();
    this.darkMode.set(next);
    document.documentElement.classList.toggle('dark', next);
    localStorage.setItem(THEME_KEY, next ? 'dark' : 'light');
  }

  async login(email: string, password: string): Promise<UserDto> {
    const res = await firstValueFrom(
      this.http.post<AuthTokensResponse>(`${this.baseUrl}/auth/login`, { email, password }),
    );
    this.persist(res);
    return res.user;
  }

  async register(name: string, email: string, password: string): Promise<UserDto> {
    const res = await firstValueFrom(
      this.http.post<AuthTokensResponse>(`${this.baseUrl}/auth/register`, {
        name,
        email,
        password,
      }),
    );
    this.persist(res);
    return res.user;
  }

  async exchangeOAuthCode(code: string): Promise<UserDto> {
    const res = await firstValueFrom(
      this.http.post<AuthTokensResponse>(`${this.baseUrl}/auth/oauth/exchange`, { code }),
    );
    this.persist(res);
    return res.user;
  }

  async getOAuthProviders(): Promise<OAuthProviderStatus[]> {
    try {
      const res = await firstValueFrom(
        this.http.get<{ providers: OAuthProviderStatus[] }>(`${this.baseUrl}/auth/oauth/providers`),
      );
      return res.providers;
    } catch {
      return [
        { provider: 'google', displayName: 'Google', enabled: false },
        { provider: 'meta', displayName: 'Meta', enabled: false },
      ];
    }
  }

  oauthStartUrl(provider: string, returnTo = ''): string {
    const query = returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : '';
    return `${this.baseUrl}/auth/${encodeURIComponent(provider)}${query}`;
  }

  async refreshAccessToken(): Promise<string | null> {
    const current = this.state();
    if (!current?.refreshToken) {
      this.clear();
      return null;
    }
    if (this.refreshPromise) {
      return this.refreshPromise;
    }

    this.refreshPromise = firstValueFrom(
      this.http.post<AuthTokensResponse>(`${this.baseUrl}/auth/refresh`, {
        refreshToken: current.refreshToken,
      }),
    )
      .then((res) => {
        this.persist(res);
        return res.accessToken;
      })
      .catch(() => {
        this.clear();
        return null;
      })
      .finally(() => {
        this.refreshPromise = null;
      });

    return this.refreshPromise;
  }

  async reloadProfile(): Promise<UserDto | null> {
    if (!this.isAuthenticated()) return null;
    try {
      const res = await firstValueFrom(
        this.http.get<{ user: UserDto }>(`${this.baseUrl}/profile`),
      );
      const current = this.state();
      if (current) {
        this.persist({ ...current, user: res.user });
      }
      return res.user;
    } catch {
      return null;
    }
  }

  setUser(user: UserDto): void {
    const current = this.state();
    if (current) {
      this.persist({ ...current, user });
    }
  }

  async logout(): Promise<void> {
    try {
      if (this.isAuthenticated()) {
        await firstValueFrom(this.http.post(`${this.baseUrl}/auth/logout`, {}));
      }
    } catch {
      // Clear local session regardless of backend network errors.
    } finally {
      this.clear();
      await this.router.navigateByUrl('/login');
    }
  }

  forgotPassword(email: string): Promise<TokenDispatchResponse> {
    return firstValueFrom(
      this.http.post<TokenDispatchResponse>(`${this.baseUrl}/auth/forgot-password`, { email }),
    );
  }

  resetPassword(email: string, token: string, password: string): Promise<{ message: string }> {
    return firstValueFrom(
      this.http.post<{ message: string }>(`${this.baseUrl}/auth/reset-password`, {
        email,
        token,
        password,
      }),
    );
  }

  resendVerification(): Promise<TokenDispatchResponse> {
    return firstValueFrom(
      this.http.post<TokenDispatchResponse>(
        `${this.baseUrl}/auth/email/verification-notification`,
        {},
      ),
    );
  }

  verifyEmail(token: string): Promise<{ message: string }> {
    return firstValueFrom(
      this.http.post<{ message: string }>(`${this.baseUrl}/auth/email/verify`, { token }),
    );
  }

  clear(): void {
    this.state.set(null);
    localStorage.removeItem(STORAGE_KEY);
  }

  private persist(res: AuthTokensResponse | PersistedSession): void {
    const next: PersistedSession = {
      accessToken: res.accessToken,
      refreshToken: res.refreshToken,
      sessionId: res.sessionId,
      user: res.user,
    };
    this.state.set(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }

  private readStorage(): PersistedSession | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as PersistedSession;
    } catch {
      return null;
    }
  }

  private initTheme(): boolean {
    const saved = localStorage.getItem(THEME_KEY);
    const isDark = saved === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    return isDark;
  }
}
