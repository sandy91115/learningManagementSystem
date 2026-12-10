import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { basename, extname, normalize, relative, resolve } from 'node:path';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { MediaKind } from '@lokshala/contracts';

export interface UploadedBinaryFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

const MIME_ALLOWLIST: Record<MediaKind, Set<string>> = {
  image: new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
  video: new Set(['video/mp4', 'video/webm', 'video/ogg', 'video/quicktime']),
  audio: new Set(['audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/wav', 'audio/webm']),
  document: new Set([
    'application/pdf',
    'text/plain',
    'text/csv',
    'text/markdown',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ]),
  archive: new Set(['application/zip', 'application/x-zip-compressed']),
};

@Injectable()
export class MediaStorageService {
  private readonly rootDir: string;
  private readonly maxBytes: number;

  constructor(config: ConfigService) {
    const rawDir = config.get<string>('MEDIA_STORAGE_DIR', 'storage/media');
    this.rootDir = resolve(process.cwd(), rawDir);
    const maxMb = Math.max(1, Number(config.get<string>('UPLOAD_MAX_MB', '100')) || 100);
    this.maxBytes = maxMb * 1024 * 1024;
  }

  detectOrValidateKind(mime: string, requestedKind?: string): MediaKind {
    const cleanMime = mime.toLowerCase().trim();
    if (requestedKind?.trim()) {
      const kind = requestedKind.trim().toLowerCase() as MediaKind;
      const allow = MIME_ALLOWLIST[kind];
      if (!allow) {
        throw new BadRequestException('Invalid media kind. Use image, video, audio, document, or archive.');
      }
      if (!allow.has(cleanMime)) {
        throw new BadRequestException(`MIME type "${cleanMime}" is not allowed for media kind "${kind}".`);
      }
      return kind;
    }

    for (const [kind, allow] of Object.entries(MIME_ALLOWLIST) as Array<[MediaKind, Set<string>]>) {
      if (allow.has(cleanMime)) return kind;
    }
    throw new BadRequestException(`Unsupported file type "${cleanMime}".`);
  }

  async saveUpload(
    file: UploadedBinaryFile,
    folder: string,
    requestedKind?: string,
  ): Promise<{ relativePath: string; originalName: string; mime: string; size: number; kind: MediaKind }> {
    if (!file || !file.buffer || file.size <= 0) {
      throw new BadRequestException('Please attach a non-empty file.');
    }
    if (file.size > this.maxBytes) {
      throw new BadRequestException(`File exceeds maximum upload size of ${Math.round(this.maxBytes / (1024 * 1024))} MB.`);
    }

    const kind = this.detectOrValidateKind(file.mimetype, requestedKind);
    const safeOriginal = basename(file.originalname.replace(/\\/g, '/'))
      .replace(/[^\x20-\x7E]/g, '_')
      .slice(0, 180) || 'upload.bin';
    const rawExt = extname(safeOriginal).toLowerCase();
    const safeExt = /^\.[a-z0-9]{1,10}$/.test(rawExt) ? rawExt : '';
    const safeFolder = folder.replace(/[^a-z0-9/_-]/gi, '').replace(/^\/+|\/+$/g, '') || 'library';
    const fileName = `${randomUUID()}${safeExt}`;
    const relativePath = `${safeFolder}/${fileName}`;
    const absolutePath = this.resolveSafePath(relativePath);

    await mkdir(resolve(absolutePath, '..'), { recursive: true });
    await writeFile(absolutePath, file.buffer);

    return {
      relativePath,
      originalName: safeOriginal,
      mime: file.mimetype.toLowerCase().trim(),
      size: file.size,
      kind,
    };
  }

  resolveExistingFile(relativePath: string): string {
    const abs = this.resolveSafePath(relativePath);
    if (!existsSync(abs)) {
      throw new NotFoundException('Stored media file could not be found on disk.');
    }
    return abs;
  }

  async deleteQuietly(relativePath: string): Promise<void> {
    if (!relativePath) return;
    try {
      const abs = this.resolveSafePath(relativePath);
      await unlink(abs);
    } catch {
      // File may already be missing; ignore cleanup failures.
    }
  }

  private resolveSafePath(relativePath: string): string {
    const normalized = normalize(relativePath).replace(/^([/\\])+/, '');
    const resolved = resolve(this.rootDir, normalized);
    const rel = relative(this.rootDir, resolved);
    if (rel.startsWith('..') || resolve(this.rootDir, rel) !== resolved) {
      throw new BadRequestException('Invalid media storage path.');
    }
    return resolved;
  }
}
