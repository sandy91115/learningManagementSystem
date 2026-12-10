import { DomainException } from '@lokshala/common';
import type { IOAuthProvider, OAuthVerifiedProfile } from '../../domain/ports';

export interface MetaOAuthConfig {
  enabled: boolean;
  appId: string;
  appSecret: string;
  redirectUri: string;
  graphVersion: string;
}

interface MetaTokenResponse {
  access_token?: string;
}

interface MetaUserInfoResponse {
  id?: string;
  name?: string;
  email?: string;
  picture?: {
    data?: {
      url?: string;
    };
  };
}

export class MetaOAuthProvider implements IOAuthProvider {
  readonly key = 'meta' as const;
  readonly displayName = 'Meta';

  constructor(private readonly config: MetaOAuthConfig) {}

  isEnabled(): boolean {
    return Boolean(this.config.enabled && this.config.appId && this.config.appSecret);
  }

  buildAuthorizationUrl(params: { state: string; codeChallenge: string }): string {
    const query = new URLSearchParams({
      client_id: this.config.appId,
      redirect_uri: this.config.redirectUri,
      response_type: 'code',
      scope: 'public_profile,email',
      state: params.state,
      code_challenge: params.codeChallenge,
      code_challenge_method: 'S256',
    });
    return `https://www.facebook.com/${this.config.graphVersion}/dialog/oauth?${query.toString()}`;
  }

  async exchangeCodeForProfile(params: {
    code: string;
    codeVerifier: string;
  }): Promise<OAuthVerifiedProfile> {
    const tokenParams = new URLSearchParams({
      client_id: this.config.appId,
      client_secret: this.config.appSecret,
      redirect_uri: this.config.redirectUri,
      code: params.code,
      code_verifier: params.codeVerifier,
    });

    const tokenUrl = `https://graph.facebook.com/${this.config.graphVersion}/oauth/access_token?${tokenParams.toString()}`;
    const tokenRes = await fetch(tokenUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });

    if (!tokenRes.ok) {
      throw DomainException.unavailable('Unable to complete Meta token exchange.');
    }

    const tokenJson = (await tokenRes.json()) as MetaTokenResponse;
    if (!tokenJson.access_token) {
      throw DomainException.unavailable('Meta did not return an access token.');
    }

    const profileUrl = `https://graph.facebook.com/${this.config.graphVersion}/me?fields=id,name,email,picture.type(large)`;
    const profileRes = await fetch(profileUrl, {
      headers: {
        Authorization: `Bearer ${tokenJson.access_token}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(10_000),
    });

    if (!profileRes.ok) {
      throw DomainException.unavailable('Unable to retrieve Meta profile information.');
    }

    const profile = (await profileRes.json()) as MetaUserInfoResponse;
    const providerAccountId = (profile.id ?? '').trim();
    const email = (profile.email ?? '').trim().toLowerCase();
    const name = (profile.name ?? '').trim().slice(0, 100) || 'Learner';

    if (!providerAccountId || !email) {
      throw DomainException.failedPrecondition(
        'Your Meta account must share an email address to sign in.',
      );
    }

    return {
      provider: 'meta',
      providerAccountId,
      email,
      emailVerified: true,
      name,
      avatarUrl: profile.picture?.data?.url?.trim() || null,
    };
  }
}
