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
  type AuthTokensResponse,
  type CompleteOAuthRequest,
  type CompleteOAuthResponse,
  type ExchangeOAuthCodeRequest,
  type OAuthProvidersResponse,
  type StartOAuthRequest,
  type StartOAuthResponse,
} from '@lokshala/contracts';
import { AUTH_TOKENS } from '../auth.tokens';
import type { AuthRuntimeConfig, IOAuthProvider, IUserRepository } from '../domain/ports';
import { RbacService } from './rbac.service';
import { SessionService } from './session.service';

interface OAuthStatePayload {
  provider: string;
  codeVerifier: string;
  returnTo: string;
}

const STATE_TTL_SECONDS = 600;
const EXCHANGE_CODE_TTL_SECONDS = 60;

@Injectable()
export class OAuthService {
  private readonly registry: Map<string, IOAuthProvider>;

  constructor(
    @Inject(AUTH_TOKENS.OAUTH_PROVIDERS) providers: IOAuthProvider[],
    @Inject(AUTH_TOKENS.USER_REPOSITORY) private readonly users: IUserRepository,
    @Inject(AUTH_TOKENS.AUTH_CONFIG) private readonly config: AuthRuntimeConfig,
    @Inject(COMMON_TOKENS.HASHING_PORT) private readonly hasher: IHashingPort,
    @Inject(COMMON_TOKENS.CACHE_PORT) private readonly cache: ICachePort,
    @Inject(COMMON_TOKENS.EVENT_BUS_PORT) private readonly eventBus: IEventBusPort,
    private readonly rbacService: RbacService,
    private readonly sessionService: SessionService,
  ) {
    this.registry = new Map(providers.map((provider) => [provider.key, provider]));
  }

  getProviders(): OAuthProvidersResponse {
    return {
      providers: [...this.registry.values()].map((provider) => ({
        provider: provider.key,
        displayName: provider.displayName,
        enabled: provider.isEnabled(),
      })),
    };
  }

  async startOAuth(req: StartOAuthRequest): Promise<StartOAuthResponse> {
    const provider = this.resolveEnabledProvider(req.provider);

    if (!(await this.cache.ping())) {
      throw DomainException.unavailable(
        'Redis is required to persist OAuth PKCE state. Start Redis and try again.',
      );
    }

    const state = this.hasher.randomToken(32);
    const codeVerifier = this.hasher.randomToken(48);
    const codeChallenge = this.hasher.sha256Base64Url(codeVerifier);
    const returnTo = this.sanitizeReturnTo(req.returnTo);

    await this.cache.set<OAuthStatePayload>(
      this.stateKey(state),
      { provider: provider.key, codeVerifier, returnTo },
      STATE_TTL_SECONDS,
    );

    const authorizationUrl = provider.buildAuthorizationUrl({ state, codeChallenge });
    return { authorizationUrl, state };
  }

  async completeOAuth(req: CompleteOAuthRequest): Promise<CompleteOAuthResponse> {
    const provider = this.resolveEnabledProvider(req.provider);
    const state = req.state.trim();
    const code = req.code.trim();

    if (!state || !code) {
      throw DomainException.unauthenticated(`${provider.displayName} sign-in could not be verified.`);
    }

    const stored = await this.cache.getDel<OAuthStatePayload>(this.stateKey(state));
    if (!stored || stored.provider !== provider.key) {
      throw DomainException.unauthenticated(
        `${provider.displayName} sign-in state is invalid or expired. Please try again.`,
      );
    }

    const profile = await provider.exchangeCodeForProfile({
      code,
      codeVerifier: stored.codeVerifier,
    });

    let user = await this.users.findByOAuthAccount(provider.key, profile.providerAccountId);
    let createdNew = false;

    if (!user) {
      user = await this.users.findByEmail(profile.email);
    }

    if (!user) {
      if (!this.config.registrationOpen) {
        throw DomainException.failedPrecondition('Public registration is currently closed.');
      }

      const studentRoleId = await this.rbacService.resolveDefaultStudentRoleId();
      const randomPassword = await this.hasher.hashPassword(this.hasher.randomToken(32));
      user = await this.users.create({
        name: profile.name,
        email: profile.email,
        passwordHash: randomPassword,
        role: 'student',
        roleId: studentRoleId,
        emailVerifiedAt: profile.emailVerified ? new Date() : null,
        googleId: provider.key === 'google' ? profile.providerAccountId : null,
        metaId: provider.key === 'meta' ? profile.providerAccountId : null,
        avatarUrl: profile.avatarUrl,
      });
      createdNew = true;
    }

    user = await this.users.linkOAuthAccount({
      userId: user.id,
      provider: provider.key,
      providerAccountId: profile.providerAccountId,
      email: profile.email,
      displayName: profile.name,
      avatarUrl: profile.avatarUrl,
      markVerified: profile.emailVerified,
    });

    if (createdNew) {
      await this.eventBus.publish(EVENT_ROUTING_KEYS.USER_REGISTERED, {
        userId: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        provider: provider.key,
      });
    } else {
      await this.eventBus.publish(EVENT_ROUTING_KEYS.USER_OAUTH_LINKED, {
        userId: user.id,
        provider: provider.key,
        providerAccountId: profile.providerAccountId,
      });
    }

    const tokens = await this.sessionService.issueSessionTokens(user, {
      ipAddress: req.ipAddress,
      userAgent: req.userAgent,
    });

    const exchangeCode = this.hasher.randomToken(32);
    await this.cache.set<AuthTokensResponse>(
      this.exchangeCodeKey(exchangeCode),
      tokens,
      EXCHANGE_CODE_TTL_SECONDS,
    );

    const defaultTarget = tokens.user.canAccessStudio ? '/admin' : '/my-learning';
    return {
      exchangeCode,
      returnTo: stored.returnTo || defaultTarget,
    };
  }

  async exchangeOAuthCode(req: ExchangeOAuthCodeRequest): Promise<AuthTokensResponse> {
    const code = req.code.trim();
    if (!code) {
      throw DomainException.unauthenticated('Missing OAuth exchange code.');
    }

    const tokens = await this.cache.getDel<AuthTokensResponse>(this.exchangeCodeKey(code));
    if (!tokens) {
      throw DomainException.unauthenticated('OAuth exchange code is invalid or expired.');
    }

    return tokens;
  }

  private resolveEnabledProvider(key: string): IOAuthProvider {
    const normalized = key.trim().toLowerCase();
    const provider = this.registry.get(normalized);
    if (!provider) {
      throw DomainException.notFound(`Unsupported OAuth provider "${key}".`);
    }
    if (!provider.isEnabled()) {
      throw DomainException.failedPrecondition(
        `${provider.displayName} sign-in is not configured or enabled.`,
      );
    }
    return provider;
  }

  private sanitizeReturnTo(raw: string | undefined): string {
    const value = (raw ?? '').trim();
    if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) {
      return '';
    }
    return value.slice(0, 300);
  }

  private stateKey(state: string): string {
    return `oauth:state:${state}`;
  }

  private exchangeCodeKey(code: string): string {
    return `oauth:code:${code}`;
  }
}
