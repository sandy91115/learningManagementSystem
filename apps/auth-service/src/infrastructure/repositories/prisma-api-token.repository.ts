import { Injectable } from '@nestjs/common';
import type { ApiTokenRecord, IApiTokenRepository } from '../../domain/ports';
import { PrismaService } from '../../prisma/prisma.service';

function normalizeAbilities(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.filter((v): v is string => typeof v === 'string');
  }
  return ['*'];
}

@Injectable()
export class PrismaApiTokenRepository implements IApiTokenRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: {
    userId: number;
    name: string;
    tokenHash: string;
    abilities: string[];
    expiresAt: Date | null;
  }): Promise<ApiTokenRecord> {
    const row = await this.prisma.apiToken.create({
      data: {
        userId: input.userId,
        name: input.name,
        tokenHash: input.tokenHash,
        abilities: input.abilities,
        expiresAt: input.expiresAt,
      },
    });
    return { ...row, abilities: normalizeAbilities(row.abilities) };
  }

  async findById(id: number): Promise<ApiTokenRecord | null> {
    const row = await this.prisma.apiToken.findUnique({ where: { id } });
    return row ? { ...row, abilities: normalizeAbilities(row.abilities) } : null;
  }

  async listByUser(userId: number): Promise<ApiTokenRecord[]> {
    const rows = await this.prisma.apiToken.findMany({
      where: { userId },
      orderBy: { id: 'desc' },
    });
    return rows.map((row) => ({ ...row, abilities: normalizeAbilities(row.abilities) }));
  }

  async touchLastUsed(id: number, usedAt: Date): Promise<void> {
    await this.prisma.apiToken.update({
      where: { id },
      data: { lastUsedAt: usedAt },
    });
  }

  async deleteById(id: number): Promise<void> {
    await this.prisma.apiToken.delete({ where: { id } });
  }
}
