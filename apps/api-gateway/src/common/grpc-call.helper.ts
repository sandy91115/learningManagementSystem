import type { ActorContext, JsonPayload, UserDto } from '@lokshala/contracts';
import { lastValueFrom, timeout, type Observable } from 'rxjs';

export function callGrpc<T>(stream$: Observable<T>, timeoutMs = 8000): Promise<T> {
  return lastValueFrom(stream$.pipe(timeout(timeoutMs)));
}

export async function callGrpcJson<T>(stream$: Observable<JsonPayload>, timeoutMs = 10_000): Promise<T> {
  const payload = await callGrpc(stream$, timeoutMs);
  return JSON.parse(payload.json) as T;
}

export function toActorContext(user: UserDto, manageAllPermission = 'courses.manage_all'): ActorContext {
  const canManageAll =
    user.role === 'admin' || (user.effectivePermissions ?? []).includes(manageAllPermission);
  return { userId: user.id, canManageAll };
}
