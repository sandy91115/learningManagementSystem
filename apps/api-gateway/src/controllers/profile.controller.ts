import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  OnModuleInit,
  Param,
  ParseIntPipe,
  Put,
  UseGuards,
} from '@nestjs/common';
import type { ClientGrpc } from '@nestjs/microservices';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  GRPC_CLIENT_TOKENS,
  GRPC_SERVICES,
  type IAuthGrpcClient,
  type UserDto,
} from '@lokshala/contracts';
import { CurrentSessionId, CurrentUser, RateLimit } from '../common/decorators';
import { callGrpc } from '../common/grpc-call.helper';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { UpdatePasswordDto, UpdateProfileDto } from '../dto/auth.dto';

@ApiTags('Account & Sessions')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('v1/profile')
export class ProfileController implements OnModuleInit {
  private authClient!: IAuthGrpcClient;

  constructor(@Inject(GRPC_CLIENT_TOKENS.AUTH) private readonly grpcClient: ClientGrpc) {}

  onModuleInit(): void {
    this.authClient = this.grpcClient.getService<IAuthGrpcClient>(GRPC_SERVICES.AUTH);
  }

  @Get()
  @ApiOperation({ summary: 'Get authenticated user profile, roles & effective permissions' })
  me(@CurrentUser() user: UserDto) {
    return callGrpc(this.authClient.getProfile({ userId: user.id }));
  }

  @Put()
  @ApiOperation({ summary: 'Update profile name, avatar URL, or instructor payout details' })
  update(@CurrentUser() user: UserDto, @Body() dto: UpdateProfileDto) {
    return callGrpc(
      this.authClient.updateProfile({
        userId: user.id,
        name: dto.name,
        avatarUrl: dto.avatarUrl ?? user.avatarUrl ?? '',
        payoutDetails: dto.payoutDetails ?? user.payoutDetails ?? '',
      }),
    );
  }

  @Put('password')
  @RateLimit('profile-password', 5, 60)
  @ApiOperation({ summary: 'Change current account password' })
  updatePassword(@CurrentUser() user: UserDto, @Body() dto: UpdatePasswordDto) {
    return callGrpc(
      this.authClient.updatePassword({
        userId: user.id,
        currentPassword: dto.currentPassword,
        newPassword: dto.newPassword,
      }),
    );
  }

  @Get('sessions')
  @ApiOperation({ summary: 'List active & recent device sessions for current user' })
  listSessions(@CurrentUser() user: UserDto) {
    return callGrpc(this.authClient.listMySessions({ userId: user.id }));
  }

  @Delete('sessions/:id')
  @ApiOperation({ summary: 'Revoke one device session belonging to current user' })
  revokeSession(@CurrentUser() user: UserDto, @Param('id', ParseIntPipe) id: number) {
    return callGrpc(this.authClient.revokeMySession({ userId: user.id, sessionRecordId: id }));
  }

  @Delete('sessions')
  @ApiOperation({ summary: 'Revoke all other active sessions except current device' })
  revokeOtherSessions(@CurrentUser() user: UserDto, @CurrentSessionId() sessionId: string) {
    return callGrpc(
      this.authClient.revokeOtherSessions({ userId: user.id, currentSessionId: sessionId }),
    );
  }
}
