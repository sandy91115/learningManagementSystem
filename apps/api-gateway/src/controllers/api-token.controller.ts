import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  OnModuleInit,
  Param,
  ParseIntPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { ClientGrpc } from '@nestjs/microservices';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  GRPC_CLIENT_TOKENS,
  GRPC_SERVICES,
  type ApiTokenDto,
  type IAuthGrpcClient,
  type UserDto,
} from '@lokshala/contracts';
import type { Request } from 'express';
import {
  CurrentApiToken,
  CurrentUser,
  RateLimit,
  RequirePermissions,
  RequireStudioAccess,
} from '../common/decorators';
import { callGrpc } from '../common/grpc-call.helper';
import { ApiTokenGuard } from '../common/guards/api-token.guard';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import { extractRequestContext } from '../common/request-context';
import { IssueApiTokenDto, ProgrammaticTokenLoginDto } from '../dto/auth.dto';

@ApiTags('Programmatic API Tokens')
@Controller('v1')
export class ApiTokenController implements OnModuleInit {
  private authClient!: IAuthGrpcClient;

  constructor(@Inject(GRPC_CLIENT_TOKENS.AUTH) private readonly grpcClient: ClientGrpc) {}

  onModuleInit(): void {
    this.authClient = this.grpcClient.getService<IAuthGrpcClient>(GRPC_SERVICES.AUTH);
  }

  @Post('auth/tokens')
  @RateLimit('api-token-issue', 10, 60)
  @ApiOperation({ summary: 'Issue a scoped REST API v1 personal access token using credentials' })
  async issueViaCredentials(@Body() dto: ProgrammaticTokenLoginDto, @Req() req: Request) {
    const ctx = extractRequestContext(req);
    const auth = await callGrpc(
      this.authClient.login({ email: dto.email, password: dto.password, ...ctx }),
    );
    await callGrpc(this.authClient.logout({ userId: auth.user.id, sessionId: auth.sessionId }));
    return callGrpc(
      this.authClient.issueApiToken({
        userId: auth.user.id,
        name: dto.deviceName,
        abilities: dto.abilities ?? ['*'],
        expiresAt: '',
      }),
    );
  }

  @Get('auth/me')
  @UseGuards(ApiTokenGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Inspect user and scopes for a programmatic Bearer API token' })
  tokenMe(@CurrentUser() user: UserDto, @CurrentApiToken() token: ApiTokenDto) {
    return { user, token };
  }

  @Delete('auth/tokens/current')
  @UseGuards(ApiTokenGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke the currently presented programmatic API token' })
  revokeCurrent(@CurrentUser() user: UserDto, @CurrentApiToken() token: ApiTokenDto) {
    return callGrpc(
      this.authClient.revokeApiToken({
        userId: user.id,
        tokenId: token.id,
        allowAnyUser: false,
      }),
    );
  }

  @Get('admin/integrations/tokens')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireStudioAccess()
  @RequirePermissions('api_tokens.manage')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List personal access tokens owned by current Studio member' })
  listAdminTokens(@CurrentUser() user: UserDto) {
    return callGrpc(this.authClient.listApiTokens({ userId: user.id }));
  }

  @Post('admin/integrations/tokens')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireStudioAccess()
  @RequirePermissions('api_tokens.manage')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a scoped API token from Admin Studio' })
  createAdminToken(@CurrentUser() user: UserDto, @Body() dto: IssueApiTokenDto) {
    return callGrpc(
      this.authClient.issueApiToken({
        userId: user.id,
        name: dto.name,
        abilities: dto.abilities ?? ['*'],
        expiresAt: dto.expiresAt ?? '',
      }),
    );
  }

  @Delete('admin/integrations/tokens/:id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequireStudioAccess()
  @RequirePermissions('api_tokens.manage')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke an API token from Admin Studio' })
  deleteAdminToken(@CurrentUser() user: UserDto, @Param('id', ParseIntPipe) id: number) {
    return callGrpc(
      this.authClient.revokeApiToken({
        userId: user.id,
        tokenId: id,
        allowAnyUser: user.role === 'admin',
      }),
    );
  }
}
