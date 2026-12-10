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
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import type { ClientGrpc } from '@nestjs/microservices';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { GRPC_CLIENT_TOKENS, GRPC_SERVICES, type IAuthGrpcClient } from '@lokshala/contracts';
import { RequirePermissions, RequireStudioAccess } from '../common/decorators';
import { callGrpc } from '../common/grpc-call.helper';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/guards/permissions.guard';
import {
  AssignUserRolesDto,
  CreateRoleDto,
  UpdateRoleDto,
  UpdateUserPermissionsDto,
} from '../dto/rbac.dto';

@ApiTags('Admin Studio — RBAC & Login Activity')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequireStudioAccess()
@Controller('v1/admin')
export class AdminRbacController implements OnModuleInit {
  private authClient!: IAuthGrpcClient;

  constructor(@Inject(GRPC_CLIENT_TOKENS.AUTH) private readonly grpcClient: ClientGrpc) {}

  onModuleInit(): void {
    this.authClient = this.grpcClient.getService<IAuthGrpcClient>(GRPC_SERVICES.AUTH);
  }

  @Get('permissions')
  @RequirePermissions('roles.manage')
  @ApiOperation({ summary: 'Get the canonical 29 RBAC permissions grouped by Studio section' })
  permissionsCatalog() {
    return callGrpc(this.authClient.listPermissionsCatalog({}));
  }

  @Get('roles')
  @RequirePermissions('roles.manage')
  @ApiOperation({ summary: 'List all built-in and custom RBAC roles' })
  listRoles() {
    return callGrpc(this.authClient.listRoles({}));
  }

  @Post('roles')
  @RequirePermissions('roles.manage')
  @ApiOperation({ summary: 'Create a custom RBAC role' })
  createRole(@Body() dto: CreateRoleDto) {
    return callGrpc(
      this.authClient.createRole({
        name: dto.name,
        slug: dto.slug ?? '',
        description: dto.description ?? '',
        permissions: dto.permissions,
      })
    );
  }

  @Put('roles/:id')
  @RequirePermissions('roles.manage')
  @ApiOperation({ summary: 'Update role metadata and permission grants' })
  updateRole(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateRoleDto) {
    return callGrpc(
      this.authClient.updateRole({
        roleId: id,
        name: dto.name,
        description: dto.description ?? '',
        permissions: dto.permissions,
      })
    );
  }

  @Delete('roles/:id')
  @RequirePermissions('roles.manage')
  @ApiOperation({ summary: 'Delete an unassigned custom RBAC role' })
  deleteRole(@Param('id', ParseIntPipe) id: number) {
    return callGrpc(this.authClient.deleteRole({ roleId: id }));
  }

  @Get('users')
  @RequirePermissions('roles.manage')
  @ApiOperation({ summary: 'Search paginated platform users with role & permission metadata' })
  listUsers(
    @Query('page') page = '1',
    @Query('limit') limit = '20',
    @Query('search') search = '',
    @Query('role') role = 'all'
  ) {
    return callGrpc(
      this.authClient.listUsers({
        page: Number(page) || 1,
        limit: Number(limit) || 20,
        search,
        role,
      })
    );
  }

  @Put('users/:id/roles')
  @RequirePermissions('roles.manage')
  @ApiOperation({ summary: 'Assign primary role and optional additional roles to a user' })
  assignUserRoles(@Param('id', ParseIntPipe) id: number, @Body() dto: AssignUserRolesDto) {
    return callGrpc(
      this.authClient.assignUserRoles({
        userId: id,
        primaryRoleSlug: dto.primaryRoleSlug,
        additionalRoleSlugs: dto.additionalRoleSlugs ?? [],
      })
    );
  }

  @Put('users/:id/permissions')
  @RequirePermissions('roles.manage')
  @ApiOperation({ summary: 'Sync direct user-level permission overrides' })
  updateUserPermissions(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateUserPermissionsDto
  ) {
    return callGrpc(
      this.authClient.updateUserPermissions({
        userId: id,
        permissions: dto.permissions,
      })
    );
  }

  @Get('logins')
  @RequirePermissions('students.manage')
  @ApiOperation({ summary: 'List global user login & device session activity' })
  listLogins(
    @Query('page') page = '1',
    @Query('limit') limit = '20',
    @Query('search') search = '',
    @Query('status') status = 'all'
  ) {
    return callGrpc(
      this.authClient.listLoginActivity({
        page: Number(page) || 1,
        limit: Number(limit) || 20,
        search,
        status,
      })
    );
  }

  @Delete('logins/:id')
  @RequirePermissions('students.manage')
  @ApiOperation({ summary: 'Force-revoke a user device session' })
  revokeLogin(@Param('id', ParseIntPipe) id: number) {
    return callGrpc(this.authClient.adminRevokeSession({ sessionRecordId: id }));
  }
}
