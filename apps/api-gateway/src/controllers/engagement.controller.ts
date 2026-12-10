import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  OnModuleInit,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import type { ClientGrpc } from '@nestjs/microservices';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  GRPC_CLIENT_TOKENS,
  GRPC_SERVICES,
  type IEngagementGrpcClient,
  type UserDto,
} from '@lokshala/contracts';
import { CurrentUser } from '../common/decorators';
import { callGrpc, callGrpcJson, toActorContext } from '../common/grpc-call.helper';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

@ApiTags('Branding & Notifications')
@Controller('v1')
export class EngagementController implements OnModuleInit {
  private engagementClient!: IEngagementGrpcClient;

  constructor(@Inject(GRPC_CLIENT_TOKENS.ENGAGEMENT) private readonly grpcClient: ClientGrpc) {}

  onModuleInit(): void {
    this.engagementClient = this.grpcClient.getService<IEngagementGrpcClient>(GRPC_SERVICES.ENGAGEMENT);
  }

  @Get('branding')
  @ApiOperation({ summary: 'Public platform branding and auth display flags' })
  getBranding() {
    return callGrpcJson(this.engagementClient.getPublicBranding({}));
  }

  @Get('notifications/unread-count')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Get authenticated user unread notification badge count' })
  getUnreadCount(@CurrentUser() user: UserDto) {
    return callGrpcJson(this.engagementClient.getUnreadCount({ actor: toActorContext(user) }));
  }

  @Post('notifications/read-all')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Mark all notifications as read for current user' })
  markAllRead(@CurrentUser() user: UserDto) {
    return callGrpc(this.engagementClient.markAllNotificationsRead({ actor: toActorContext(user) }));
  }

  @Get('notifications')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'List authenticated user notifications' })
  listNotifications(
    @CurrentUser() user: UserDto,
    @Query('unreadOnly') unreadOnly = 'false',
    @Query('limit') limit = '40',
  ) {
    return callGrpcJson(
      this.engagementClient.listNotifications({
        actor: toActorContext(user),
        unreadOnly: unreadOnly === 'true',
        limit: Number(limit) || 40,
      }),
    );
  }

  @Post('notifications/:id/read')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Mark a single notification as read' })
  markRead(@CurrentUser() user: UserDto, @Param('id') id: string) {
    return callGrpc(this.engagementClient.markNotificationRead({ actor: toActorContext(user), id }));
  }

  @Delete('notifications/:id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Delete a notification' })
  deleteNotification(@CurrentUser() user: UserDto, @Param('id') id: string) {
    return callGrpc(this.engagementClient.deleteNotification({ actor: toActorContext(user), id }));
  }
}
