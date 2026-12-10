import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma';
import type { ISessionRepository, SessionRecord } from '../../domain/ports';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class PrismaSessionRepository implements ISessionRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: {
    userId: number;
    sessionId: string;
    refreshTokenHash: string;
    refreshExpiresAt: Date;
    ipAddress: string | null;
    userAgent: string | null;
    deviceLabel: string;
  }): Promise<SessionRecord> {
    return this.prisma.userSession.create({
      data: {
        userId: input.userId,
        sessionId: input.sessionId,
        refreshTokenHash: input.refreshTokenHash,
        refreshExpiresAt: input.refreshExpiresAt,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
        deviceLabel: input.deviceLabel,
        lastActiveAt: new Date(),
      },
    });
  }

  async findBySessionId(sessionId: string): Promise<SessionRecord | null> {
    return this.prisma.userSession.findUnique({ where: { sessionId } });
  }

  async findById(id: number): Promise<SessionRecord | null> {
    return this.prisma.userSession.findUnique({ where: { id } });
  }

  async findByRefreshTokenHash(refreshTokenHash: string): Promise<SessionRecord | null> {
    return this.prisma.userSession.findUnique({ where: { refreshTokenHash } });
  }

  async rotateRefreshToken(
    id: number,
    input: {
      refreshTokenHash: string;
      refreshExpiresAt: Date;
      ipAddress: string | null;
      lastActiveAt: Date;
    },
  ): Promise<SessionRecord> {
    return this.prisma.userSession.update({
      where: { id },
      data: {
        refreshTokenHash: input.refreshTokenHash,
        refreshExpiresAt: input.refreshExpiresAt,
        ipAddress: input.ipAddress,
        lastActiveAt: input.lastActiveAt,
      },
    });
  }

  async touch(sessionId: string, ipAddress: string | null, lastActiveAt: Date): Promise<void> {
    await this.prisma.userSession.updateMany({
      where: { sessionId, revokedAt: null },
      data: { lastActiveAt, ...(ipAddress ? { ipAddress } : {}) },
    });
  }

  async revokeByIds(ids: number[], revokedAt: Date): Promise<void> {
    if (ids.length === 0) return;
    await this.prisma.userSession.updateMany({
      where: { id: { in: ids }, revokedAt: null },
      data: { revokedAt, refreshTokenHash: null },
    });
  }

  async revokeBySessionId(sessionId: string, revokedAt: Date): Promise<void> {
    await this.prisma.userSession.updateMany({
      where: { sessionId, revokedAt: null },
      data: { revokedAt, refreshTokenHash: null },
    });
  }

  async findExcessActiveSessions(userId: number, keepLimit: number): Promise<SessionRecord[]> {
    return this.prisma.userSession.findMany({
      where: { userId, revokedAt: null },
      orderBy: [{ lastActiveAt: 'desc' }, { id: 'desc' }],
      skip: keepLimit,
      take: 100,
    });
  }

  async findByUser(userId: number): Promise<SessionRecord[]> {
    return this.prisma.userSession.findMany({
      where: { userId },
      orderBy: [{ lastActiveAt: 'desc' }, { id: 'desc' }],
      take: 50,
    });
  }

  async revokeOthers(
    userId: number,
    exceptSessionId: string | null,
    revokedAt: Date,
  ): Promise<string[]> {
    const where: Prisma.UserSessionWhereInput = {
      userId,
      revokedAt: null,
      ...(exceptSessionId ? { sessionId: { not: exceptSessionId } } : {}),
    };
    const targets = await this.prisma.userSession.findMany({
      where,
      select: { id: true, sessionId: true },
    });
    if (targets.length === 0) return [];
    await this.prisma.userSession.updateMany({
      where: { id: { in: targets.map((t) => t.id) } },
      data: { revokedAt, refreshTokenHash: null },
    });
    return targets.map((t) => t.sessionId);
  }

  async listActivity(input: {
    page: number;
    limit: number;
    search?: string;
    status?: string;
  }): Promise<{ items: SessionRecord[]; total: number }> {
    const where: Prisma.UserSessionWhereInput = {};
    if (input.status === 'active') where.revokedAt = null;
    else if (input.status === 'revoked') where.revokedAt = { not: null };

    const search = input.search?.trim();
    if (search) {
      where.OR = [
        { ipAddress: { contains: search, mode: 'insensitive' } },
        { deviceLabel: { contains: search, mode: 'insensitive' } },
        { user: { name: { contains: search, mode: 'insensitive' } } },
        { user: { email: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const skip = (Math.max(1, input.page) - 1) * input.limit;
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.userSession.findMany({
        where,
        include: { user: { select: { name: true, email: true } } },
        orderBy: [{ lastActiveAt: 'desc' }, { id: 'desc' }],
        skip,
        take: input.limit,
      }),
      this.prisma.userSession.count({ where }),
    ]);

    return {
      total,
      items: rows.map((row) => ({
        ...row,
        userName: row.user.name,
        userEmail: row.user.email,
      })),
    };
  }
}
