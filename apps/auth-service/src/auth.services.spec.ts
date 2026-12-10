import { describe, expect, it, beforeEach } from 'vitest';
import {
  InMemoryCacheAdapter,
  NoopEventBusAdapter,
  ScryptHashingAdapter,
} from '@lokshala/common';
import { ALL_PERMISSION_KEYS, EVENT_ROUTING_KEYS, type OAuthProviderKey } from '@lokshala/contracts';
import type {
  ApiTokenRecord,
  AuthRuntimeConfig,
  EmailVerificationRecord,
  IApiTokenRepository,
  IOAuthProvider,
  IRecoveryTokenRepository,
  IRoleRepository,
  ISessionRepository,
  ITokenSigner,
  IUserRepository,
  OAuthVerifiedProfile,
  PasswordResetRecord,
  PermissionRecord,
  RoleRecord,
  SessionRecord,
  UserWithAccess,
} from './domain/ports';
import { computeEffectivePermissions } from './domain/user.mapper';
import { ApiTokenService } from './services/api-token.service';
import { AuthService } from './services/auth.service';
import { OAuthService } from './services/oauth.service';
import { RbacService } from './services/rbac.service';
import { SessionService } from './services/session.service';

class FakeUserRepo implements IUserRepository {
  private seq = 1;
  private users: UserWithAccess[] = [];
  private oauth = new Map<string, number>();

  async findById(id: number): Promise<UserWithAccess | null> {
    return this.users.find((u) => u.id === id) ?? null;
  }
  async findByIds(ids: number[]): Promise<UserWithAccess[]> {
    return this.users.filter((u) => ids.includes(u.id));
  }
  async findByEmail(email: string): Promise<UserWithAccess | null> {
    return this.users.find((u) => u.email === email.toLowerCase().trim()) ?? null;
  }
  async findByOAuthAccount(provider: OAuthProviderKey, id: string): Promise<UserWithAccess | null> {
    const uid = this.oauth.get(`${provider}:${id}`);
    return uid ? this.findById(uid) : null;
  }
  async create(input: Parameters<IUserRepository['create']>[0]): Promise<UserWithAccess> {
    const now = new Date();
    const user: UserWithAccess = {
      id: this.seq++,
      name: input.name,
      email: input.email.toLowerCase().trim(),
      passwordHash: input.passwordHash,
      role: input.role,
      roleId: input.roleId,
      assignedRole: {
        id: input.roleId ?? 3,
        name: input.role,
        slug: input.role,
        description: null,
        isSystem: true,
        permissions: [],
        userCount: 1,
      },
      additionalRoles: [],
      directPermissions: [],
      emailVerifiedAt: input.emailVerifiedAt ?? null,
      googleId: input.googleId ?? null,
      metaId: input.metaId ?? null,
      avatarUrl: input.avatarUrl ?? null,
      commissionPercent: null,
      payoutDetails: null,
      createdAt: now,
      updatedAt: now,
    };
    this.users.push(user);
    return user;
  }
  async updateProfile(id: number, input: Parameters<IUserRepository['updateProfile']>[1]): Promise<UserWithAccess> {
    const user = (await this.findById(id))!;
    if (input.name !== undefined) user.name = input.name;
    if (input.avatarUrl !== undefined) user.avatarUrl = input.avatarUrl;
    if (input.payoutDetails !== undefined) user.payoutDetails = input.payoutDetails;
    return user;
  }
  async updatePassword(id: number, passwordHash: string): Promise<void> {
    const user = (await this.findById(id))!;
    user.passwordHash = passwordHash;
  }
  async markEmailVerified(id: number, verifiedAt: Date): Promise<UserWithAccess> {
    const user = (await this.findById(id))!;
    user.emailVerifiedAt = verifiedAt;
    return user;
  }
  async linkOAuthAccount(input: Parameters<IUserRepository['linkOAuthAccount']>[0]): Promise<UserWithAccess> {
    const user = (await this.findById(input.userId))!;
    this.oauth.set(`${input.provider}:${input.providerAccountId}`, user.id);
    if (input.provider === 'google') user.googleId = input.providerAccountId;
    if (input.provider === 'meta') user.metaId = input.providerAccountId;
    if (input.markVerified && !user.emailVerifiedAt) user.emailVerifiedAt = new Date();
    return user;
  }
  async listPaginated(): Promise<{ items: UserWithAccess[]; total: number }> {
    return { items: this.users, total: this.users.length };
  }
  async setRoles(userId: number, primaryRoleSlug: string, primaryRoleId: number): Promise<UserWithAccess> {
    const user = (await this.findById(userId))!;
    user.role = primaryRoleSlug;
    user.roleId = primaryRoleId;
    return user;
  }
  async setDirectPermissions(userId: number): Promise<UserWithAccess> {
    return (await this.findById(userId))!;
  }
}

class FakeRoleRepo implements IRoleRepository {
  roles: RoleRecord[] = [
    { id: 1, name: 'Super Admin', slug: 'admin', description: null, isSystem: true, permissions: [...ALL_PERMISSION_KEYS], userCount: 0 },
    { id: 3, name: 'Student', slug: 'student', description: null, isSystem: true, permissions: [], userCount: 0 },
  ];
  async syncCatalog(): Promise<void> {}
  async listPermissions(): Promise<PermissionRecord[]> { return []; }
  async findPermissionsByKeys(): Promise<PermissionRecord[]> { return []; }
  async listRoles(): Promise<RoleRecord[]> { return this.roles; }
  async findById(id: number): Promise<RoleRecord | null> { return this.roles.find((r) => r.id === id) ?? null; }
  async findBySlug(slug: string): Promise<RoleRecord | null> { return this.roles.find((r) => r.slug === slug) ?? null; }
  async findBySlugs(slugs: string[]): Promise<RoleRecord[]> { return this.roles.filter((r) => slugs.includes(r.slug)); }
  async createRole(input: Parameters<IRoleRepository['createRole']>[0]): Promise<RoleRecord> {
    const r: RoleRecord = { id: this.roles.length + 10, name: input.name, slug: input.slug, description: input.description, isSystem: false, permissions: [], userCount: 0 };
    this.roles.push(r);
    return r;
  }
  async updateRole(id: number, input: Parameters<IRoleRepository['updateRole']>[1]): Promise<RoleRecord> {
    const r = (await this.findById(id))!;
    r.name = input.name;
    return r;
  }
  async deleteRole(id: number): Promise<void> {
    this.roles = this.roles.filter((r) => r.id !== id);
  }
}

class FakeSessionRepo implements ISessionRepository {
  private seq = 1;
  sessions: SessionRecord[] = [];
  async create(input: Parameters<ISessionRepository['create']>[0]): Promise<SessionRecord> {
    const now = new Date();
    const rec: SessionRecord = { id: this.seq++, ...input, lastActiveAt: now, revokedAt: null, createdAt: now };
    this.sessions.push(rec);
    return rec;
  }
  async findBySessionId(sid: string): Promise<SessionRecord | null> {
    return this.sessions.find((s) => s.sessionId === sid) ?? null;
  }
  async findById(id: number): Promise<SessionRecord | null> {
    return this.sessions.find((s) => s.id === id) ?? null;
  }
  async findByRefreshTokenHash(hash: string): Promise<SessionRecord | null> {
    return this.sessions.find((s) => s.refreshTokenHash === hash) ?? null;
  }
  async rotateRefreshToken(id: number, input: Parameters<ISessionRepository['rotateRefreshToken']>[1]): Promise<SessionRecord> {
    const s = (await this.findById(id))!;
    s.refreshTokenHash = input.refreshTokenHash;
    s.refreshExpiresAt = input.refreshExpiresAt;
    s.lastActiveAt = input.lastActiveAt;
    return s;
  }
  async touch(sid: string, _ip: string | null, at: Date): Promise<void> {
    const s = await this.findBySessionId(sid);
    if (s) s.lastActiveAt = at;
  }
  async revokeByIds(ids: number[], at: Date): Promise<void> {
    for (const s of this.sessions) {
      if (ids.includes(s.id)) { s.revokedAt = at; s.refreshTokenHash = null; }
    }
  }
  async revokeBySessionId(sid: string, at: Date): Promise<void> {
    const s = await this.findBySessionId(sid);
    if (s) { s.revokedAt = at; s.refreshTokenHash = null; }
  }
  async findExcessActiveSessions(userId: number, keepLimit: number): Promise<SessionRecord[]> {
    return this.sessions
      .filter((s) => s.userId === userId && s.revokedAt === null)
      .sort((a, b) => b.id - a.id)
      .slice(keepLimit);
  }
  async findByUser(userId: number): Promise<SessionRecord[]> {
    return this.sessions.filter((s) => s.userId === userId);
  }
  async revokeOthers(userId: number, except: string | null, at: Date): Promise<string[]> {
    const revoked: string[] = [];
    for (const s of this.sessions) {
      if (s.userId === userId && s.revokedAt === null && s.sessionId !== except) {
        s.revokedAt = at;
        s.refreshTokenHash = null;
        revoked.push(s.sessionId);
      }
    }
    return revoked;
  }
  async listActivity(): Promise<{ items: SessionRecord[]; total: number }> {
    return { items: this.sessions, total: this.sessions.length };
  }
}

class FakeApiTokenRepo implements IApiTokenRepository {
  private seq = 1;
  items: ApiTokenRecord[] = [];
  async create(input: Parameters<IApiTokenRepository['create']>[0]): Promise<ApiTokenRecord> {
    const rec: ApiTokenRecord = { id: this.seq++, ...input, lastUsedAt: null, createdAt: new Date() };
    this.items.push(rec);
    return rec;
  }
  async findById(id: number): Promise<ApiTokenRecord | null> { return this.items.find((t) => t.id === id) ?? null; }
  async listByUser(userId: number): Promise<ApiTokenRecord[]> { return this.items.filter((t) => t.userId === userId); }
  async touchLastUsed(id: number, at: Date): Promise<void> {
    const t = await this.findById(id);
    if (t) t.lastUsedAt = at;
  }
  async deleteById(id: number): Promise<void> { this.items = this.items.filter((t) => t.id !== id); }
}

class FakeRecoveryRepo implements IRecoveryTokenRepository {
  resets: PasswordResetRecord[] = [];
  verifications: EmailVerificationRecord[] = [];
  async createPasswordReset(input: Parameters<IRecoveryTokenRepository['createPasswordReset']>[0]): Promise<void> {
    this.resets.push({ id: this.resets.length + 1, ...input, usedAt: null });
  }
  async findValidPasswordReset(email: string, hash: string): Promise<PasswordResetRecord | null> {
    return this.resets.find((r) => r.email === email && r.tokenHash === hash && !r.usedAt && r.expiresAt > new Date()) ?? null;
  }
  async markPasswordResetUsed(id: number, at: Date): Promise<void> {
    const r = this.resets.find((x) => x.id === id);
    if (r) r.usedAt = at;
  }
  async createEmailVerification(input: Parameters<IRecoveryTokenRepository['createEmailVerification']>[0]): Promise<void> {
    this.verifications.push({ id: this.verifications.length + 1, ...input, usedAt: null });
  }
  async findValidEmailVerification(hash: string): Promise<EmailVerificationRecord | null> {
    return this.verifications.find((v) => v.tokenHash === hash && !v.usedAt && v.expiresAt > new Date()) ?? null;
  }
  async markEmailVerificationUsed(id: number, at: Date): Promise<void> {
    const v = this.verifications.find((x) => x.id === id);
    if (v) v.usedAt = at;
  }
}

class StubOAuthProvider implements IOAuthProvider {
  constructor(
    public readonly key: OAuthProviderKey,
    public readonly displayName: string,
    private readonly profile: OAuthVerifiedProfile,
  ) {}
  isEnabled(): boolean { return true; }
  buildAuthorizationUrl({ state, codeChallenge }: { state: string; codeChallenge: string }): string {
    return `https://idp.example/${this.key}?state=${state}&code_challenge=${codeChallenge}`;
  }
  async exchangeCodeForProfile(): Promise<OAuthVerifiedProfile> {
    return this.profile;
  }
}

describe('auth-service SOLID domain services', () => {
  const config: AuthRuntimeConfig = {
    nodeEnv: 'test',
    jwtAccessSecret: 'test-secret-1234567890',
    jwtRefreshSecret: 'test-refresh-1234567890',
    jwtAccessTtlSeconds: 900,
    jwtRefreshTtlSeconds: 604800,
    registrationOpen: true,
    maxActiveSessions: 2,
  };

  let users: FakeUserRepo;
  let roles: FakeRoleRepo;
  let sessions: FakeSessionRepo;
  let apiTokens: FakeApiTokenRepo;
  let recovery: FakeRecoveryRepo;
  let cache: InMemoryCacheAdapter;
  let events: NoopEventBusAdapter;
  let hasher: ScryptHashingAdapter;
  let signer: ITokenSigner;
  let rbacService: RbacService;
  let sessionService: SessionService;
  let authService: AuthService;
  let oauthService: OAuthService;
  let apiTokenService: ApiTokenService;

  beforeEach(() => {
    users = new FakeUserRepo();
    roles = new FakeRoleRepo();
    sessions = new FakeSessionRepo();
    apiTokens = new FakeApiTokenRepo();
    recovery = new FakeRecoveryRepo();
    cache = new InMemoryCacheAdapter();
    events = new NoopEventBusAdapter();
    hasher = new ScryptHashingAdapter();
    signer = { signAccessToken: async (p) => `jwt.${p.sub}.${p.sid}` };

    rbacService = new RbacService(roles, users, cache, events);
    sessionService = new SessionService(sessions, users, signer, config, hasher, cache, events);
    authService = new AuthService(users, recovery, config, hasher, events, rbacService, sessionService);
    oauthService = new OAuthService(
      [
        new StubOAuthProvider('google', 'Google', {
          provider: 'google',
          providerAccountId: 'g-101',
          email: 'ananya@example.com',
          emailVerified: true,
          name: 'Ananya Verma',
          avatarUrl: null,
        }),
        new StubOAuthProvider('meta', 'Meta', {
          provider: 'meta',
          providerAccountId: 'm-202',
          email: 'ananya@example.com',
          emailVerified: true,
          name: 'Ananya Verma',
          avatarUrl: 'https://cdn.example/avatar.jpg',
        }),
      ],
      users,
      config,
      hasher,
      cache,
      events,
      rbacService,
      sessionService,
    );
    apiTokenService = new ApiTokenService(apiTokens, users, hasher);
  });

  it('registers, hashes passwords with scrypt, emits event, and enforces login credentials', async () => {
    const res = await authService.register({
      name: 'Rohan Sharma',
      email: 'Rohan@Example.com',
      password: 'Password@123',
      ipAddress: '127.0.0.1',
      userAgent: 'Mozilla/5.0 Chrome/130 Windows',
    });

    expect(res.user.email).toBe('rohan@example.com');
    expect(res.accessToken).toContain('jwt.');
    expect(events.lastOf(EVENT_ROUTING_KEYS.USER_REGISTERED)?.provider).toBe('local');

    await expect(
      authService.login({
        email: 'rohan@example.com',
        password: 'wrong-password',
        ipAddress: '127.0.0.1',
        userAgent: '',
      }),
    ).rejects.toThrow('Invalid email or password.');

    const loginRes = await authService.login({
      email: 'rohan@example.com',
      password: 'Password@123',
      ipAddress: '127.0.0.1',
      userAgent: '',
    });
    expect(loginRes.user.id).toBe(res.user.id);
  });

  it('enforces maxActiveSessions and rotates refresh tokens cleanly', async () => {
    const s1 = await authService.register({
      name: 'Dev User',
      email: 'dev@example.com',
      password: 'Password@123',
      ipAddress: '10.0.0.1',
      userAgent: 'Chrome/130 Windows',
    });
    const s2 = await authService.login({
      email: 'dev@example.com',
      password: 'Password@123',
      ipAddress: '10.0.0.2',
      userAgent: 'Firefox/130 Linux',
    });
    await authService.login({
      email: 'dev@example.com',
      password: 'Password@123',
      ipAddress: '10.0.0.3',
      userAgent: 'Safari/18 Macintosh',
    });

    // maxActiveSessions is 2 so the first session must be evicted
    const v1 = await sessionService.validateAndTouch({
      userId: s1.user.id,
      sessionId: s1.sessionId,
      ipAddress: '10.0.0.1',
    });
    expect(v1.valid).toBe(false);

    const rotated = await authService.refreshTokens({
      refreshToken: s2.refreshToken,
      ipAddress: '10.0.0.2',
      userAgent: '',
    });
    expect(rotated.refreshToken).not.toBe(s2.refreshToken);

    // Reusing old refresh token must fail
    await expect(
      authService.refreshTokens({
        refreshToken: s2.refreshToken,
        ipAddress: '10.0.0.2',
        userAgent: '',
      }),
    ).rejects.toThrow('invalid or revoked');
  });

  it('completes Google and Meta OAuth with PKCE state linking the same email and blocks open redirects', async () => {
    const googleStart = await oauthService.startOAuth({
      provider: 'google',
      returnTo: 'https://evil.example/steal',
    });
    const googleDone = await oauthService.completeOAuth({
      provider: 'google',
      code: 'auth-code-1',
      state: googleStart.state,
      ipAddress: '127.0.0.1',
      userAgent: 'Chrome/130 Windows',
    });
    expect(googleDone.returnTo).toBe('/my-learning');

    const exchanged = await oauthService.exchangeOAuthCode({ code: googleDone.exchangeCode });
    expect(exchanged.user.googleLinked).toBe(true);
    expect(exchanged.user.metaLinked).toBe(false);

    // Single-use exchange code cannot be replayed
    await expect(oauthService.exchangeOAuthCode({ code: googleDone.exchangeCode })).rejects.toThrow();

    // Signing in via Meta with same verified email links the existing user
    const metaStart = await oauthService.startOAuth({ provider: 'meta', returnTo: '/profile' });
    const metaDone = await oauthService.completeOAuth({
      provider: 'meta',
      code: 'auth-code-2',
      state: metaStart.state,
      ipAddress: '127.0.0.1',
      userAgent: 'Chrome/130 Android',
    });
    expect(metaDone.returnTo).toBe('/profile');
    const metaTokens = await oauthService.exchangeOAuthCode({ code: metaDone.exchangeCode });
    expect(metaTokens.user.id).toBe(exchanged.user.id);
    expect(metaTokens.user.googleLinked).toBe(true);
    expect(metaTokens.user.metaLinked).toBe(true);
  });

  it('issues and validates scoped API tokens in <id>|<secret> format', async () => {
    const { user } = await authService.register({
      name: 'Integrator',
      email: 'api@example.com',
      password: 'Password@123',
      ipAddress: '',
      userAgent: '',
    });

    const issued = await apiTokenService.issue({
      userId: user.id,
      name: 'Zapier Read',
      abilities: ['learning:read'],
      expiresAt: '',
    });

    expect(issued.plainText).toMatch(/^\d+\|/);

    const ok = await apiTokenService.validate({
      bearerToken: issued.plainText,
      requiredAbility: 'learning:read',
    });
    expect(ok.valid).toBe(true);

    const forbidden = await apiTokenService.validate({
      bearerToken: issued.plainText,
      requiredAbility: 'admin:write',
    });
    expect(forbidden.valid).toBe(false);
    expect(forbidden.statusCode).toBe(403);

    const badSecret = await apiTokenService.validate({
      bearerToken: `${issued.token.id}|tampered-secret`,
      requiredAbility: 'learning:read',
    });
    expect(badSecret.valid).toBe(false);
    expect(badSecret.statusCode).toBe(401);
  });

  it('computes effective RBAC permissions across primary, additional roles, and direct grants', () => {
    const now = new Date();
    const instructor: UserWithAccess = {
      id: 10,
      name: 'Mentor',
      email: 'mentor@example.com',
      passwordHash: '',
      role: 'instructor',
      roleId: 2,
      assignedRole: {
        id: 2,
        name: 'Instructor',
        slug: 'instructor',
        description: null,
        isSystem: true,
        permissions: ['studio.access', 'courses.manage'],
        userCount: 1,
      },
      additionalRoles: [
        {
          id: 4,
          name: 'Reviewer',
          slug: 'reviewer',
          description: null,
          isSystem: false,
          permissions: ['assignments.grade'],
          userCount: 1,
        },
      ],
      directPermissions: ['reports.custom'],
      emailVerifiedAt: now,
      googleId: null,
      metaId: null,
      avatarUrl: null,
      commissionPercent: 70,
      payoutDetails: null,
      createdAt: now,
      updatedAt: now,
    };

    expect(computeEffectivePermissions(instructor)).toEqual([
      'assignments.grade',
      'courses.manage',
      'reports.custom',
      'studio.access',
    ]);

    const admin = { ...instructor, role: 'admin' };
    expect(computeEffectivePermissions(admin)).toHaveLength(ALL_PERMISSION_KEYS.length);
  });
});
