import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { AccessTokenPayload, ITokenSigner } from '../domain/ports';

@Injectable()
export class JwtTokenSigner implements ITokenSigner {
  constructor(
    private readonly jwtService: JwtService,
    private readonly accessSecret: string,
  ) {}

  async signAccessToken(payload: AccessTokenPayload, ttlSeconds: number): Promise<string> {
    return this.jwtService.signAsync(payload, {
      secret: this.accessSecret,
      expiresIn: ttlSeconds,
    });
  }
}
