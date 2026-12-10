import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import type { ApiTokenDto, SessionDto, UserDto } from '../models/auth.models';

@Injectable({ providedIn: 'root' })
export class AccountApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiBaseUrl;

  updateProfile(payload: { name: string; avatarUrl: string; payoutDetails: string }) {
    return firstValueFrom(this.http.put<{ user: UserDto }>(`${this.baseUrl}/profile`, payload));
  }

  updatePassword(payload: { currentPassword: string; newPassword: string }) {
    return firstValueFrom(
      this.http.put<{ message: string }>(`${this.baseUrl}/profile/password`, payload),
    );
  }

  listSessions() {
    return firstValueFrom(
      this.http.get<{ sessions: SessionDto[] }>(`${this.baseUrl}/profile/sessions`),
    );
  }

  revokeSession(id: number) {
    return firstValueFrom(
      this.http.delete<{ message: string }>(`${this.baseUrl}/profile/sessions/${id}`),
    );
  }

  revokeOtherSessions() {
    return firstValueFrom(
      this.http.delete<{ revokedCount: number }>(`${this.baseUrl}/profile/sessions`),
    );
  }

  listApiTokens() {
    return firstValueFrom(
      this.http.get<{ tokens: ApiTokenDto[] }>(`${this.baseUrl}/admin/integrations/tokens`),
    );
  }

  createApiToken(payload: { name: string; abilities: string[]; expiresAt?: string }) {
    return firstValueFrom(
      this.http.post<{ token: ApiTokenDto; plainText: string }>(
        `${this.baseUrl}/admin/integrations/tokens`,
        payload,
      ),
    );
  }

  revokeApiToken(id: number) {
    return firstValueFrom(
      this.http.delete<{ message: string }>(`${this.baseUrl}/admin/integrations/tokens/${id}`),
    );
  }
}
