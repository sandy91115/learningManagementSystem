import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import type { SystemHealthResponse } from '../models/auth.models';

@Injectable({ providedIn: 'root' })
export class HealthApi {
  private readonly http = inject(HttpClient);

  check(): Promise<SystemHealthResponse> {
    return firstValueFrom(
      this.http.get<SystemHealthResponse>(`${environment.apiBaseUrl}/health`),
    );
  }
}
