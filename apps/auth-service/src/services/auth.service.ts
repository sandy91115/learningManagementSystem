import { Inject, Injectable } from '@nestjs/common';
import {
  COMMON_TOKENS,
  DomainException,
  type IEventBusPort,
  type IHashingPort,
} from '@lokshala/common';
import {
  EVENT_ROUTING_KEYS,
  type AuthTokensResponse,
  type LoginRequest,
  type LogoutRequest,
  type MessageResponse,
  type RefreshTokensRequest,
  type RegisterRequest,
  type RequestPasswordResetRequest,
  type ResetPasswordRequest,
  type TokenDispatchResponse,
  type UpdatePasswordRequest,
  type UpdateProfileRequest,
  type UserIdRequest,
  type UserResponse,
  type VerifyEmailRequest,
} from '@lokshala/contracts';
import { AUTH_TOKENS } from '../auth.tokens';
import type {
  AuthRuntimeConfig,
  IRecoveryTokenRepository,
  IUserRepository,
} from '../domain/ports';
import { mapUserToDto } from '../domain/user.mapper';
import { RbacService } from './rbac.service';
import { SessionService } from './session.service';

@Injectable()
export class AuthService {
  constructor(
    @Inject(AUTH_TOKENS.USER_REPOSITORY) private readonly users: IUserRepository,
    @Inject(AUTH_TOKENS.RECOVERY_TOKEN_REPOSITORY)
    private readonly recoveryTokens: IRecoveryTokenRepository,
    @Inject(AUTH_TOKENS.AUTH_CONFIG) private readonly config: AuthRuntimeConfig,
    @Inject(COMMON_TOKENS.HASHING_PORT) private readonly hasher: IHashingPort,
    @Inject(COMMON_TOKENS.EVENT_BUS_PORT) private readonly eventBus: IEventBusPort,
    private readonly rbacService: RbacService,
    private readonly sessionService: SessionService,
  ) {}

  async register(req: RegisterRequest): Promise<AuthTokensResponse> {
    if (!this.config.registrationOpen) {
      throw DomainException.failedPrecondition('Public registration is currently closed.');
    }

    const name = req.name.trim();
    const email = req.email.trim().toLowerCase();
    const password = req.password;

    if (name.length < 2 || !email.includes('@') || password.length < 8) {
      throw DomainException.invalidArgument(
        'Provide a valid name (min 2 chars), email address, and password (min 8 chars).',
      );
    }

    const existing = await this.users.findByEmail(email);
    if (existing) {
      throw DomainException.alreadyExists('An account with this email address already exists.');
    }

    const passwordHash = await this.hasher.hashPassword(password);
    const studentRoleId = await this.rbacService.resolveDefaultStudentRoleId();

    const user = await this.users.create({
      name: name.slice(0, 120),
      email,
      passwordHash,
      role: 'student',
      roleId: studentRoleId,
    });

    await this.eventBus.publish(EVENT_ROUTING_KEYS.USER_REGISTERED, {
      userId: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      provider: 'local',
    });

    return this.sessionService.issueSessionTokens(user, {
      ipAddress: req.ipAddress,
      userAgent: req.userAgent,
    });
  }

  async login(req: LoginRequest): Promise<AuthTokensResponse> {
    const email = req.email.trim().toLowerCase();
    if (!email || !req.password) {
      throw DomainException.invalidArgument('Email and password are required.');
    }

    const user = await this.users.findByEmail(email);
    if (!user) {
      throw DomainException.unauthenticated('Invalid email or password.');
    }

    const matches = await this.hasher.verifyPassword(req.password, user.passwordHash);
    if (!matches) {
      throw DomainException.unauthenticated('Invalid email or password.');
    }

    return this.sessionService.issueSessionTokens(user, {
      ipAddress: req.ipAddress,
      userAgent: req.userAgent,
    });
  }

  async refreshTokens(req: RefreshTokensRequest): Promise<AuthTokensResponse> {
    return this.sessionService.rotateRefreshToken(req.refreshToken, {
      ipAddress: req.ipAddress,
    });
  }

  async logout(req: LogoutRequest): Promise<MessageResponse> {
    await this.sessionService.markLoggedOut(req.userId, req.sessionId);
    return { success: true, message: 'Signed out successfully.' };
  }

  async requestPasswordReset(req: RequestPasswordResetRequest): Promise<TokenDispatchResponse> {
    const email = req.email.trim().toLowerCase();
    const genericMessage =
      'If an account exists for that email address, a password reset link has been queued.';
    if (!email) {
      throw DomainException.invalidArgument('Email address is required.');
    }

    const user = await this.users.findByEmail(email);
    if (!user) {
      return { success: true, message: genericMessage, previewToken: '' };
    }

    const plainToken = this.hasher.randomToken(32);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
    await this.recoveryTokens.createPasswordReset({
      userId: user.id,
      email: user.email,
      tokenHash: this.hasher.sha256(plainToken),
      expiresAt,
    });

    await this.eventBus.publish(EVENT_ROUTING_KEYS.PASSWORD_RESET_REQUESTED, {
      userId: user.id,
      email: user.email,
      name: user.name,
      resetToken: plainToken,
      expiresAt: expiresAt.toISOString(),
    });

    return {
      success: true,
      message: genericMessage,
      previewToken: this.config.nodeEnv === 'production' ? '' : plainToken,
    };
  }

  async resetPassword(req: ResetPasswordRequest): Promise<MessageResponse> {
    const email = req.email.trim().toLowerCase();
    if (!email || !req.token.trim() || req.password.length < 8) {
      throw DomainException.invalidArgument(
        'Email, reset token, and a new password (min 8 chars) are required.',
      );
    }

    const tokenHash = this.hasher.sha256(req.token.trim());
    const record = await this.recoveryTokens.findValidPasswordReset(email, tokenHash);
    if (!record) {
      throw DomainException.invalidArgument('Password reset token is invalid or has expired.');
    }

    const passwordHash = await this.hasher.hashPassword(req.password);
    await this.users.updatePassword(record.userId, passwordHash);
    await this.recoveryTokens.markPasswordResetUsed(record.id, new Date());
    await this.sessionService.revokeAllForUser(record.userId);

    return { success: true, message: 'Password updated successfully. Please sign in again.' };
  }

  async requestEmailVerification(req: UserIdRequest): Promise<TokenDispatchResponse> {
    const user = await this.users.findById(req.userId);
    if (!user) {
      throw DomainException.notFound('User not found.');
    }
    if (user.emailVerifiedAt) {
      return { success: true, message: 'Email is already verified.', previewToken: '' };
    }

    const plainToken = this.hasher.randomToken(32);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await this.recoveryTokens.createEmailVerification({
      userId: user.id,
      tokenHash: this.hasher.sha256(plainToken),
      expiresAt,
    });

    await this.eventBus.publish(EVENT_ROUTING_KEYS.EMAIL_VERIFICATION_REQUESTED, {
      userId: user.id,
      email: user.email,
      name: user.name,
      verificationToken: plainToken,
      expiresAt: expiresAt.toISOString(),
    });

    return {
      success: true,
      message: 'Verification email queued.',
      previewToken: this.config.nodeEnv === 'production' ? '' : plainToken,
    };
  }

  async verifyEmail(req: VerifyEmailRequest): Promise<MessageResponse> {
    if (!req.token.trim()) {
      throw DomainException.invalidArgument('Verification token is required.');
    }
    const record = await this.recoveryTokens.findValidEmailVerification(
      this.hasher.sha256(req.token.trim()),
    );
    if (!record) {
      throw DomainException.invalidArgument('Verification link is invalid or has expired.');
    }

    const now = new Date();
    const user = await this.users.markEmailVerified(record.userId, now);
    await this.recoveryTokens.markEmailVerificationUsed(record.id, now);
    await this.eventBus.publish(EVENT_ROUTING_KEYS.EMAIL_VERIFIED, {
      userId: user.id,
      email: user.email,
    });

    return { success: true, message: 'Email address verified successfully.' };
  }

  async getProfile(req: UserIdRequest): Promise<UserResponse> {
    const user = await this.users.findById(req.userId);
    if (!user) {
      throw DomainException.notFound('User not found.');
    }
    return { user: mapUserToDto(user) };
  }

  async updateProfile(req: UpdateProfileRequest): Promise<UserResponse> {
    const user = await this.users.findById(req.userId);
    if (!user) {
      throw DomainException.notFound('User not found.');
    }
    const name = req.name.trim();
    if (name.length < 2) {
      throw DomainException.invalidArgument('Name must be at least 2 characters.');
    }
    const updated = await this.users.updateProfile(user.id, {
      name: name.slice(0, 120),
      avatarUrl: req.avatarUrl.trim() || null,
      payoutDetails: req.payoutDetails.trim() || null,
    });
    return { user: mapUserToDto(updated) };
  }

  async updatePassword(req: UpdatePasswordRequest): Promise<MessageResponse> {
    const user = await this.users.findById(req.userId);
    if (!user) {
      throw DomainException.notFound('User not found.');
    }
    if (req.newPassword.length < 8) {
      throw DomainException.invalidArgument('New password must be at least 8 characters.');
    }
    const matches = await this.hasher.verifyPassword(req.currentPassword, user.passwordHash);
    if (!matches) {
      throw DomainException.invalidArgument('Current password is incorrect.');
    }
    const nextHash = await this.hasher.hashPassword(req.newPassword);
    await this.users.updatePassword(user.id, nextHash);
    return { success: true, message: 'Password updated successfully.' };
  }
}
