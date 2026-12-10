import type { Observable } from 'rxjs';

export interface HealthRequest {}

export interface HealthResponse {
  service: string;
  status: 'ok' | 'degraded' | 'down' | string;
  database: 'up' | 'down' | string;
  redis: 'up' | 'down' | string;
  rabbitmq: 'up' | 'down' | string;
  timestamp: string;
}

export interface IHealthGrpcClient {
  health(request: HealthRequest): Observable<HealthResponse>;
}
