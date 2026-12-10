import { createReadStream } from 'node:fs';
import {
  Controller,
  Get,
  Inject,
  OnModuleInit,
  Param,
  ParseIntPipe,
  Query,
  Res,
} from '@nestjs/common';
import type { ClientGrpc } from '@nestjs/microservices';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  GRPC_CLIENT_TOKENS,
  GRPC_SERVICES,
  type ICourseGrpcClient,
  type MediaAssetDto,
} from '@lokshala/contracts';
import type { Response } from 'express';
import { RateLimit } from '../common/decorators';
import { callGrpcJson } from '../common/grpc-call.helper';
import { MediaStorageService } from '../common/media-storage.service';

@ApiTags('Public Catalog & Media')
@Controller('v1')
export class CatalogController implements OnModuleInit {
  private courseClient!: ICourseGrpcClient;

  constructor(
    @Inject(GRPC_CLIENT_TOKENS.COURSE) private readonly grpcClient: ClientGrpc,
    private readonly storage: MediaStorageService,
  ) {}

  onModuleInit(): void {
    this.courseClient = this.grpcClient.getService<ICourseGrpcClient>(GRPC_SERVICES.COURSE);
  }

  @Get('courses')
  @RateLimit('catalog', 90, 60)
  @ApiOperation({ summary: 'Browse Redis-cached published course catalog with filters and sorting' })
  listCourses(
    @Query('page') page = '1',
    @Query('limit') limit = '9',
    @Query('search') search = '',
    @Query('category') category = '',
    @Query('tag') tag = '',
    @Query('level') level = 'all',
    @Query('price') price = 'all',
    @Query('featured') featured = 'false',
    @Query('sort') sort = 'newest',
  ) {
    return callGrpcJson(
      this.courseClient.listPublicCatalog({
        page: Number(page) || 1,
        limit: Number(limit) || 9,
        search,
        category,
        tag,
        level,
        price,
        featuredOnly: featured === 'true',
        sort,
      }),
    );
  }

  @Get('courses/:slug')
  @RateLimit('catalog', 90, 60)
  @ApiOperation({ summary: 'Get published course detail by slug (non-preview lessons redacted)' })
  getCourse(@Param('slug') slug: string) {
    return callGrpcJson(this.courseClient.getPublicCourseBySlug({ slug }));
  }

  @Get('courses/:slug/lessons/:lessonId/preview')
  @RateLimit('catalog', 60, 60)
  @ApiOperation({ summary: 'Read a published preview lesson without enrolling' })
  previewLesson(@Param('slug') slug: string, @Param('lessonId', ParseIntPipe) lessonId: number) {
    return callGrpcJson(this.courseClient.getPublicLessonPreview({ slug, lessonId }));
  }

  @Get('taxonomy/:type')
  @ApiOperation({ summary: 'List public course categories or tags for storefront filtering' })
  listTaxonomy(@Param('type') type: string) {
    return callGrpcJson(this.courseClient.listTaxonomy({ type }));
  }

  @Get('media/:id')
  @ApiOperation({ summary: 'Stream a stored media asset by ID' })
  async streamMedia(@Param('id', ParseIntPipe) id: number, @Res() res: Response): Promise<void> {
    const { asset } = await callGrpcJson<{ asset: MediaAssetDto }>(
      this.courseClient.getMediaAsset({ id }),
    );
    const filePath = this.storage.resolveExistingFile(asset.path);
    const safeName = asset.originalName.replace(/["\r\n]/g, '_');
    res.setHeader('Content-Type', asset.mime || 'application/octet-stream');
    res.setHeader('Content-Length', String(asset.size));
    res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    createReadStream(filePath).pipe(res);
  }
}
