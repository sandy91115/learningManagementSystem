import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  OnModuleInit,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  GRPC_CLIENT_TOKENS,
  GRPC_SERVICES,
  type IAuthGrpcClient,
  type UserDto,
} from '@lokshala/contracts';
import type { Request, Response } from 'express';
import { CurrentSessionId, CurrentUser, RateLimit } from '../common/decorators';
import { callGrpc } from '../common/grpc-call.helper';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { extractRequestContext } from '../common/request-context';
import {
  ExchangeOAuthCodeDto,
  ForgotPasswordDto,
  LoginDto,
  RefreshTokenDto,
  RegisterDto,
  ResetPasswordDto,
  VerifyEmailDto,
} from '../dto/auth.dto';

@ApiTags('Authentication & OAuth')
@Controller('v1/auth')
export class AuthController implements OnModuleInit {
  private authClient!: IAuthGrpcClient;
  private readonly frontendUrl: string;

  constructor(
    @Inject(GRPC_CLIENT_TOKENS.AUTH) private readonly grpcClient: ClientGrpc,
    config: ConfigService,
  ) {
    this.frontendUrl = config.get<string>('FRONTEND_URL', 'http://localhost:4200').replace(/\/+$/, '');
  }

  onModuleInit(): void {
    this.authClient = this.grpcClient.getService<IAuthGrpcClient>(GRPC_SERVICES.AUTH);
  }

  @Post('register')
  @RateLimit('register', 10, 60)
  @ApiOperation({ summary: 'Register a new student account' })
  register(@Body() dto: RegisterDto, @Req() req: Request) {
    const ctx = extractRequestContext(req);
    return callGrpc(this.authClient.register({ ...dto, ...ctx }));
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @RateLimit('login', 20, 60)
  @ApiOperation({ summary: 'Sign in with email & password' })
  login(@Body() dto: LoginDto, @Req() req: Request) {
    const ctx = extractRequestContext(req);
    return callGrpc(this.authClient.login({ ...dto, ...ctx }));
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @RateLimit('refresh', 30, 60)
  @ApiOperation({ summary: 'Rotate refresh token and issue a fresh access JWT' })
  refresh(@Body() dto: RefreshTokenDto, @Req() req: Request) {
    const ctx = extractRequestContext(req);
    return callGrpc(this.authClient.refreshTokens({ refreshToken: dto.refreshToken, ...ctx }));
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke current device session' })
  logout(@CurrentUser() user: UserDto, @CurrentSessionId() sessionId: string) {
    return callGrpc(this.authClient.logout({ userId: user.id, sessionId }));
  }

  @Get('oauth/providers')
  @ApiOperation({ summary: 'List configured social OAuth 2.0 providers (Google, Meta)' })
  providers() {
    return callGrpc(this.authClient.getOAuthProviders({}));
  }

  @Post('oauth/exchange')
  @HttpCode(HttpStatus.OK)
  @RateLimit('oauth-exchange', 20, 60)
  @ApiOperation({ summary: 'Exchange single-use OAuth callback code for access & refresh tokens' })
  exchangeOAuthCode(@Body() dto: ExchangeOAuthCodeDto) {
    return callGrpc(this.authClient.exchangeOAuthCode({ code: dto.code }));
  }

  @Get('google')
  @RateLimit('oauth-start', 20, 60)
  @ApiOperation({ summary: 'Start Google OAuth 2.0 PKCE authorization redirect' })
  startGoogle(@Query('returnTo') returnTo: string | undefined, @Res() res: Response): Promise<void> {
    return this.handleStartOAuth('google', returnTo, res);
  }

  @Get('google/callback')
  @RateLimit('oauth-callback', 20, 60)
  @ApiOperation({ summary: 'Handle Google OAuth 2.0 callback and redirect to Angular SPA' })
  googleCallback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error_description') errorDescription: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    return this.handleCompleteOAuth('google', code, state, errorDescription, req, res);
  }

  @Get('meta')
  @RateLimit('oauth-start', 20, 60)
  @ApiOperation({ summary: 'Start Meta (Facebook) OAuth 2.0 PKCE authorization redirect' })
  startMeta(@Query('returnTo') returnTo: string | undefined, @Res() res: Response): Promise<void> {
    return this.handleStartOAuth('meta', returnTo, res);
  }

  @Get('meta/callback')
  @RateLimit('oauth-callback', 20, 60)
  @ApiOperation({ summary: 'Handle Meta (Facebook) OAuth 2.0 callback and redirect to Angular SPA' })
  metaCallback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error_description') errorDescription: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    return this.handleCompleteOAuth('meta', code, state, errorDescription, req, res);
  }

  private async handleStartOAuth(
    provider: string,
    returnTo: string | undefined,
    res: Response,
  ): Promise<void> {
    try {
      const result = await callGrpc(
        this.authClient.startOAuth({ provider, returnTo: returnTo ?? '' }),
      );
      res.redirect(302, result.authorizationUrl);
    } catch (err) {
      const msg = (err as { details?: string; message?: string })?.details || 'OAuth login unavailable.';
      res.redirect(302, `${this.frontendUrl}/login?error=${encodeURIComponent(msg)}`);
    }
  }

  private async handleCompleteOAuth(
    provider: string,
    code: string | undefined,
    state: string | undefined,
    errorDescription: string | undefined,
    req: Request,
    res: Response,
  ): Promise<void> {
    if (errorDescription) {
      res.redirect(302, `${this.frontendUrl}/login?error=${encodeURIComponent(errorDescription)}`);
      return;
    }

    try {
      const ctx = extractRequestContext(req);
      const result = await callGrpc(
        this.authClient.completeOAuth({
          provider,
          code: code ?? '',
          state: state ?? '',
          ...ctx,
        }),
      );
      const query = new URLSearchParams({
        code: result.exchangeCode,
        returnTo: result.returnTo,
      });
      res.redirect(302, `${this.frontendUrl}/auth/callback?${query.toString()}`);
    } catch (err) {
      const msg =
        (err as { details?: string; message?: string })?.details ||
        'Social authentication could not be verified.';
      res.redirect(302, `${this.frontendUrl}/login?error=${encodeURIComponent(msg)}`);
    }
  }

  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @RateLimit('forgot-password', 5, 60)
  @ApiOperation({ summary: 'Queue a password reset token event via RabbitMQ' })
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return callGrpc(this.authClient.requestPasswordReset({ email: dto.email }));
  }

  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @RateLimit('reset-password', 5, 60)
  @ApiOperation({ summary: 'Reset password using issued token and revoke active sessions' })
  resetPassword(@Body() dto: ResetPasswordDto) {
    return callGrpc(this.authClient.resetPassword(dto));
  }

  @Post('email/verification-notification')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @RateLimit('verify-send', 3, 60)
  @ApiOperation({ summary: 'Queue an email verification token event via RabbitMQ' })
  resendVerification(@CurrentUser() user: UserDto) {
    return callGrpc(this.authClient.requestEmailVerification({ userId: user.id }));
  }

  @Post('email/verify')
  @HttpCode(HttpStatus.OK)
  @RateLimit('verify-confirm', 6, 60)
  @ApiOperation({ summary: 'Verify account email address with token' })
  verifyEmail(@Body() dto: VerifyEmailDto) {
    return callGrpc(this.authClient.verifyEmail({ token: dto.token }));
  }
}
