import { Inject, Injectable } from '@nestjs/common';
import {
  COMMON_TOKENS,
  DomainException,
  type ICachePort,
  type IEventBusPort,
  type IHashingPort,
} from '@lokshala/common';
import {
  EVENT_ROUTING_KEYS,
  type AdminRevokeSessionRequest,
  type AuthTokensResponse,
  type ListLoginActivityRequest,
  type MessageResponse,
  type PaginatedSessionsResponse,
  type RevokeCountResponse,
  type RevokeMySessionRequest,
  type RevokeOtherSessionsRequest,
  type SessionsResponse,
  type ValidateSessionRequest,
  type ValidateSessionResponse,
} from '@lokshala/contracts';
import { AUTH_TOKENS } from '../auth.tokens';
import { parseDeviceLabel } from '../domain/device-label';
import type {
  AuthRuntimeConfig,
  ISessionRepository,
  ITokenSigner,
  IUserRepository,
  UserWithAccess,
} from '../domain/ports';
import { mapSessionToDto, mapUserToDto } from '../domain/user.mapper';

interface CachedSessionState {
  userId: number;
  revoked: boolean;
  lastTouchedMs: number;
}

const SESSION_CACHE_TTL_SECONDS = 900;
const TOUCH_THROTTLE_MS = 60_000;

@Injectable()
export class SessionService {
  constructor(
    @Inject(AUTH_TOKENS.SESSION_REPOSITORY) private readonly sessions: ISessionRepository,
    @Inject(AUTH_TOKENS.USER_REPOSITORY) private readonly users: IUserRepository,
    @Inject(AUTH_TOKENS.TOKEN_SIGNER) private readonly tokenSigner: ITokenSigner,
    @Inject(AUTH_TOKENS.AUTH_CONFIG) private readonly config: AuthRuntimeConfig,
    @Inject(COMMON_TOKENS.HASHING_PORT) private readonly hasher: IHashingPort,
    @Inject(COMMON_TOKENS.CACHE_PORT) private readonly cache: ICachePort,
    @Inject(COMMON_TOKENS.EVENT_BUS_PORT) private readonly eventBus: IEventBusPort,
  ) {}

  async issueSessionTokens(
    user: UserWithAccess,
    context: { ipAddress?: string; userAgent?: string },
  ): Promise<AuthTokensResponse> {
    const sessionId = this.hasher.randomToken(30);
    const refreshToken = this.hasher.randomToken(48);
    const refreshTokenHash = this.hasher.sha256(refreshToken);
    const now = Date.now();
    const refreshExpiresAt = new Date(now + this.config.jwtRefreshTtlSeconds * 1000);
    const userAgent = (context.userAgent ?? '').slice(0, 500) || null;
    const ipAddress = (context.ipAddress ?? '').slice(0, 45) || null;

    await this.sessions.create({
      userId: user.id,
      sessionId,
      refreshTokenHash,
      refreshExpiresAt,
      ipAddress,
      userAgent,
      deviceLabel: parseDeviceLabel(userAgent),
    });

    await this.cacheSession(sessionId, { userId: user.id, revoked: false, lastTouchedMs: now });
    await this.enforceLimit(user.id);

    const accessToken = await this.tokenSigner.signAccessToken(
      { sub: user.id, sid: sessionId, role: user.role, email: user.email },
      this.config.jwtAccessTtlSeconds,
    );

    return {
      accessToken,
      refreshToken,
      expiresIn: this.config.jwtAccessTtlSeconds,
      sessionId,
      user: mapUserToDto(user),
    };
  }

  async rotateRefreshToken(
    refreshToken: string,
    context: { ipAddress?: string },
  ): Promise<AuthTokensResponse> {
    if (!refreshToken.trim()) {
      throw DomainException.unauthenticated('Refresh token is required.');
    }

    const tokenHash = this.hasher.sha256(refreshToken.trim());
    const session = await this.sessions.findByRefreshTokenHash(tokenHash);
    if (!session || session.revokedAt !== null) {
      throw DomainException.unauthenticated('Refresh token is invalid or revoked.');
    }
    if (!session.refreshExpiresAt || session.refreshExpiresAt.getTime() <= Date.now()) {
      await this.sessions.revokeByIds([session.id], new Date());
      await this.cacheSession(session.sessionId, {
        userId: session.userId,
        revoked: true,
        lastTouchedMs: Date.now(),
      });
      throw DomainException.unauthenticated('Refresh token has expired. Please sign in again.');
    }

    const user = await this.users.findById(session.userId);
    if (!user) {
      throw DomainException.unauthenticated('Account no longer exists.');
    }

    const nextRefreshToken = this.hasher.randomToken(48);
    const nextRefreshHash = this.hasher.sha256(nextRefreshToken);
    const now = new Date();
    const nextExpiresAt = new Date(now.getTime() + this.config.jwtRefreshTtlSeconds * 1000);

    await this.sessions.rotateRefreshToken(session.id, {
      refreshTokenHash: nextRefreshHash,
      refreshExpiresAt: nextExpiresAt,
      ipAddress: (context.ipAddress ?? '').slice(0, 45) || session.ipAddress,
      lastActiveAt: now,
    });

    await this.cacheSession(session.sessionId, {
      userId: user.id,
      revoked: false,
      lastTouchedMs: now.getTime(),
    });

    const accessToken = await this.tokenSigner.signAccessToken(
      { sub: user.id, sid: session.sessionId, role: user.role, email: user.email },
      this.config.jwtAccessTtlSeconds,
    );

    return {
      accessToken,
      refreshToken: nextRefreshToken,
      expiresIn: this.config.jwtAccessTtlSeconds,
      sessionId: session.sessionId,
      user: mapUserToDto(user),
    };
  }

  async validateAndTouch(req: ValidateSessionRequest): Promise<ValidateSessionResponse> {
    if (!req.userId || !req.sessionId) {
      return { valid: false, reason: 'Missing session identifier.' };
    }

    const nowMs = Date.now();
    const cached = await this.cache.get<CachedSessionState>(this.cacheKey(req.sessionId));

    if (cached) {
      if (cached.userId !== req.userId || cached.revoked) {
        return { valid: false, reason: 'Session has been revoked.' };
      }
      if (nowMs - cached.lastTouchedMs >= TOUCH_THROTTLE_MS) {
        await this.sessions.touch(req.sessionId, req.ipAddress || null, new Date(nowMs));
        await this.cacheSession(req.sessionId, { ...cached, lastTouchedMs: nowMs });
      }
    } else {
      const record = await this.sessions.findBySessionId(req.sessionId);
      if (!record || record.userId !== req.userId) {
        return { valid: false, reason: 'Session not found.' };
      }
      if (record.revokedAt !== null) {
        await this.cacheSession(req.sessionId, {
          userId: record.userId,
          revoked: true,
          lastTouchedMs: nowMs,
        });
        return { valid: false, reason: 'Session has been revoked.' };
      }
      if (nowMs - record.lastActiveAt.getTime() >= TOUCH_THROTTLE_MS) {
        await this.sessions.touch(req.sessionId, req.ipAddress || null, new Date(nowMs));
      }
      await this.cacheSession(req.sessionId, {
        userId: record.userId,
        revoked: false,
        lastTouchedMs: nowMs,
      });
    }

    const user = await this.users.findById(req.userId);
    if (!user) {
      return { valid: false, reason: 'User not found.' };
    }

    return { valid: true, reason: '', user: mapUserToDto(user) };
  }

  async markLoggedOut(userId: number, sessionId: string): Promise<void> {
    if (!sessionId) return;
    const now = new Date();
    await this.sessions.revokeBySessionId(sessionId, now);
    await this.cacheSession(sessionId, { userId, revoked: true, lastTouchedMs: now.getTime() });
    await this.eventBus.publish(EVENT_ROUTING_KEYS.SESSION_REVOKED, {
      userId,
      sessionIds: [sessionId],
      reason: 'logout',
    });
  }

  async listMySessions(userId: number): Promise<SessionsResponse> {
    const records = await this.sessions.findByUser(userId);
    return { sessions: records.map(mapSessionToDto) };
  }

  async revokeMySession(req: RevokeMySessionRequest): Promise<MessageResponse> {
    const record = await this.sessions.findById(req.sessionRecordId);
    if (!record || record.userId !== req.userId) {
      throw DomainException.notFound('Session not found.');
    }

    const now = new Date();
    await this.sessions.revokeByIds([record.id], now);
    await this.cacheSession(record.sessionId, {
      userId: record.userId,
      revoked: true,
      lastTouchedMs: now.getTime(),
    });
    await this.eventBus.publish(EVENT_ROUTING_KEYS.SESSION_REVOKED, {
      userId: record.userId,
      sessionIds: [record.sessionId],
      reason: 'user_revoke',
    });

    return { success: true, message: 'Device session revoked.' };
  }

  async revokeOtherSessions(req: RevokeOtherSessionsRequest): Promise<RevokeCountResponse> {
    const now = new Date();
    const revokedSessionIds = await this.sessions.revokeOthers(
      req.userId,
      req.currentSessionId || null,
      now,
    );

    await Promise.all(
      revokedSessionIds.map((sid) =>
        this.cacheSession(sid, { userId: req.userId, revoked: true, lastTouchedMs: now.getTime() }),
      ),
    );

    if (revokedSessionIds.length > 0) {
      await this.eventBus.publish(EVENT_ROUTING_KEYS.SESSION_REVOKED, {
        userId: req.userId,
        sessionIds: revokedSessionIds,
        reason: 'revoke_others',
      });
    }

    return { success: true, revokedCount: revokedSessionIds.length };
  }

  async revokeAllForUser(userId: number): Promise<number> {
    const result = await this.revokeOtherSessions({ userId, currentSessionId: '' });
    return result.revokedCount;
  }

  async listLoginActivity(req: ListLoginActivityRequest): Promise<PaginatedSessionsResponse> {
    const page = Math.max(1, req.page || 1);
    const limit = Math.min(100, Math.max(1, req.limit || 20));
    const result = await this.sessions.listActivity({
      page,
      limit,
      search: req.search,
      status: req.status || 'all',
    });
    return {
      items: result.items.map(mapSessionToDto),
      total: result.total,
      page,
      limit,
    };
  }

  async adminRevokeSession(req: AdminRevokeSessionRequest): Promise<MessageResponse> {
    const record = await this.sessions.findById(req.sessionRecordId);
    if (!record) {
      throw DomainException.notFound('Session not found.');
    }
    const now = new Date();
    await this.sessions.revokeByIds([record.id], now);
    await this.cacheSession(record.sessionId, {
      userId: record.userId,
      revoked: true,
      lastTouchedMs: now.getTime(),
    });
    await this.eventBus.publish(EVENT_ROUTING_KEYS.SESSION_REVOKED, {
      userId: record.userId,
      sessionIds: [record.sessionId],
      reason: 'admin_revoke',
    });
    return { success: true, message: 'Session revoked by administrator.' };
  }

  private async enforceLimit(userId: number): Promise<void> {
    const limit = this.config.maxActiveSessions;
    if (limit <= 0) return;

    const excess = await this.sessions.findExcessActiveSessions(userId, limit);
    if (excess.length === 0) return;

    const now = new Date();
    await this.sessions.revokeByIds(
      excess.map((s) => s.id),
      now,
    );
    await Promise.all(
      excess.map((s) =>
        this.cacheSession(s.sessionId, { userId, revoked: true, lastTouchedMs: now.getTime() }),
      ),
    );
    await this.eventBus.publish(EVENT_ROUTING_KEYS.SESSION_REVOKED, {
      userId,
      sessionIds: excess.map((s) => s.sessionId),
      reason: 'limit_exceeded',
    });
  }

  private cacheKey(sessionId: string): string {
    return `session:${sessionId}`;
  }

  private async cacheSession(sessionId: string, state: CachedSessionState): Promise<void> {
    await this.cache.set(this.cacheKey(sessionId), state, SESSION_CACHE_TTL_SECONDS);
  }
}
