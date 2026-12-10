import { DomainException } from '@lokshala/common';
import type { IOAuthProvider, OAuthVerifiedProfile } from '../../domain/ports';

export interface GoogleOAuthConfig {
  enabled: boolean;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

interface GoogleTokenResponse {
  access_token?: string;
}

interface GoogleUserInfoResponse {
  sub?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
}

export class GoogleOAuthProvider implements IOAuthProvider {
  readonly key = 'google' as const;
  readonly displayName = 'Google';

  constructor(private readonly config: GoogleOAuthConfig) {}

  isEnabled(): boolean {
    return Boolean(this.config.enabled && this.config.clientId && this.config.clientSecret);
  }

  buildAuthorizationUrl(params: { state: string; codeChallenge: string }): string {
    const query = new URLSearchParams({
      client_id: this.config.clientId,
      redirect_uri: this.config.redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state: params.state,
      code_challenge: params.codeChallenge,
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${query.toString()}`;
  }

  async exchangeCodeForProfile(params: {
    code: string;
    codeVerifier: string;
  }): Promise<OAuthVerifiedProfile> {
    const body = new URLSearchParams({
      code: params.code,
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
      redirect_uri: this.config.redirectUri,
      grant_type: 'authorization_code',
      code_verifier: params.codeVerifier,
    });

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: body.toString(),
      signal: AbortSignal.timeout(10_000),
    });

    if (!tokenRes.ok) {
      throw DomainException.unavailable('Unable to complete Google token exchange.');
    }

    const tokenJson = (await tokenRes.json()) as GoogleTokenResponse;
    if (!tokenJson.access_token) {
      throw DomainException.unavailable('Google did not return an access token.');
    }

    const profileRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: {
        Authorization: `Bearer ${tokenJson.access_token}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(10_000),
    });

    if (!profileRes.ok) {
      throw DomainException.unavailable('Unable to retrieve Google profile information.');
    }

    const profile = (await profileRes.json()) as GoogleUserInfoResponse;
    const providerAccountId = (profile.sub ?? '').trim();
    const email = (profile.email ?? '').trim().toLowerCase();
    const name = (profile.name ?? '').trim().slice(0, 100) || 'Learner';

    if (!providerAccountId || !email || !profile.email_verified) {
      throw DomainException.failedPrecondition(
        'Your Google account must have a verified email address to sign in.',
      );
    }

    return {
      provider: 'google',
      providerAccountId,
      email,
      emailVerified: true,
      name,
      avatarUrl: profile.picture?.trim() || null,
    };
  }
}
