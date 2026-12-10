import { Injectable } from '@nestjs/common';
import type {
  EmailVerificationRecord,
  IRecoveryTokenRepository,
  PasswordResetRecord,
} from '../../domain/ports';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class PrismaRecoveryTokenRepository implements IRecoveryTokenRepository {
  constructor(private readonly prisma: PrismaService) {}

  async createPasswordReset(input: {
    userId: number;
    email: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void> {
    await this.prisma.passwordResetToken.create({
      data: {
        userId: input.userId,
        email: input.email.toLowerCase().trim(),
        tokenHash: input.tokenHash,
        expiresAt: input.expiresAt,
      },
    });
  }

  async findValidPasswordReset(
    email: string,
    tokenHash: string,
  ): Promise<PasswordResetRecord | null> {
    return this.prisma.passwordResetToken.findFirst({
      where: {
        email: email.toLowerCase().trim(),
        tokenHash,
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
    });
  }

  async markPasswordResetUsed(id: number, usedAt: Date): Promise<void> {
    await this.prisma.passwordResetToken.update({ where: { id }, data: { usedAt } });
  }

  async createEmailVerification(input: {
    userId: number;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void> {
    await this.prisma.emailVerificationToken.create({ data: input });
  }

  async findValidEmailVerification(tokenHash: string): Promise<EmailVerificationRecord | null> {
    return this.prisma.emailVerificationToken.findFirst({
      where: {
        tokenHash,
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
    });
  }

  async markEmailVerificationUsed(id: number, usedAt: Date): Promise<void> {
    await this.prisma.emailVerificationToken.update({ where: { id }, data: { usedAt } });
  }
}
