import { Inject, Injectable } from '@nestjs/common';
import { COMMON_TOKENS, DomainException, type IHashingPort } from '@lokshala/common';
import {
  VALID_API_TOKEN_ABILITIES,
  type ApiTokensResponse,
  type IssueApiTokenRequest,
  type IssuedApiTokenResponse,
  type MessageResponse,
  type RevokeApiTokenRequest,
  type UserIdRequest,
  type ValidateApiTokenRequest,
  type ValidateApiTokenResponse,
} from '@lokshala/contracts';
import { AUTH_TOKENS } from '../auth.tokens';
import type { IApiTokenRepository, IUserRepository } from '../domain/ports';
import { mapApiTokenToDto, mapUserToDto } from '../domain/user.mapper';

const VALID_ABILITIES_SET = new Set<string>(VALID_API_TOKEN_ABILITIES);

@Injectable()
export class ApiTokenService {
  constructor(
    @Inject(AUTH_TOKENS.API_TOKEN_REPOSITORY) private readonly tokens: IApiTokenRepository,
    @Inject(AUTH_TOKENS.USER_REPOSITORY) private readonly users: IUserRepository,
    @Inject(COMMON_TOKENS.HASHING_PORT) private readonly hasher: IHashingPort,
  ) {}

  async issue(req: IssueApiTokenRequest): Promise<IssuedApiTokenResponse> {
    const name = req.name.trim();
    if (!name) {
      throw DomainException.invalidArgument('API token name is required.');
    }

    const user = await this.users.findById(req.userId);
    if (!user) {
      throw DomainException.notFound('User not found.');
    }

    const rawAbilities = (req.abilities ?? []).map((a) => a.trim()).filter(Boolean);
    const abilities = rawAbilities.length === 0 ? ['*'] : [...new Set(rawAbilities)];
    const invalid = abilities.filter((a) => !VALID_ABILITIES_SET.has(a));
    if (invalid.length > 0) {
      throw DomainException.invalidArgument(`Unsupported API token abilities: ${invalid.join(', ')}`);
    }

    let expiresAt: Date | null = null;
    if (req.expiresAt?.trim()) {
      const parsed = new Date(req.expiresAt.trim());
      if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) {
        throw DomainException.invalidArgument('Token expiration must be a valid future ISO date.');
      }
      expiresAt = parsed;
    }

    const secret = this.hasher.randomToken(36);
    const record = await this.tokens.create({
      userId: user.id,
      name: name.slice(0, 120),
      tokenHash: this.hasher.sha256(secret),
      abilities,
      expiresAt,
    });

    return {
      token: mapApiTokenToDto(record),
      plainText: `${record.id}|${secret}`,
    };
  }

  async list(req: UserIdRequest): Promise<ApiTokensResponse> {
    const records = await this.tokens.listByUser(req.userId);
    return { tokens: records.map(mapApiTokenToDto) };
  }

  async revoke(req: RevokeApiTokenRequest): Promise<MessageResponse> {
    const record = await this.tokens.findById(req.tokenId);
    if (!record || (!req.allowAnyUser && record.userId !== req.userId)) {
      throw DomainException.notFound('API token not found.');
    }
    await this.tokens.deleteById(record.id);
    return { success: true, message: 'API token revoked.' };
  }

  async validate(req: ValidateApiTokenRequest): Promise<ValidateApiTokenResponse> {
    const bearer = (req.bearerToken ?? '').trim();
    const pipeIdx = bearer.indexOf('|');
    if (pipeIdx <= 0) {
      return { valid: false, reason: 'Invalid or expired API token.', statusCode: 401 };
    }

    const idPart = bearer.slice(0, pipeIdx);
    const secret = bearer.slice(pipeIdx + 1);
    if (!/^\d+$/.test(idPart) || !secret) {
      return { valid: false, reason: 'Invalid or expired API token.', statusCode: 401 };
    }

    const record = await this.tokens.findById(Number(idPart));
    if (!record) {
      return { valid: false, reason: 'Invalid or expired API token.', statusCode: 401 };
    }
    if (record.expiresAt && record.expiresAt.getTime() <= Date.now()) {
      return { valid: false, reason: 'API token has expired.', statusCode: 401 };
    }

    const candidateHash = this.hasher.sha256(secret);
    if (!this.hasher.timingSafeEquals(record.tokenHash, candidateHash)) {
      return { valid: false, reason: 'Invalid or expired API token.', statusCode: 401 };
    }

    const requiredAbility = (req.requiredAbility ?? '').trim();
    if (
      requiredAbility &&
      !record.abilities.includes('*') &&
      !record.abilities.includes(requiredAbility)
    ) {
      return {
        valid: false,
        reason: `API token lacks required ability: ${requiredAbility}`,
        statusCode: 403,
      };
    }

    const user = await this.users.findById(record.userId);
    if (!user) {
      return { valid: false, reason: 'Invalid or expired API token.', statusCode: 401 };
    }

    await this.tokens.touchLastUsed(record.id, new Date());

    return {
      valid: true,
      reason: '',
      statusCode: 200,
      token: mapApiTokenToDto(record),
      user: mapUserToDto(user),
    };
  }
}
