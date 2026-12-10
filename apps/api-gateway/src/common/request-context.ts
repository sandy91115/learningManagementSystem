import type { Request } from 'express';

export function extractRequestContext(req: Request): { ipAddress: string; userAgent: string } {
  const forwarded = req.headers['x-forwarded-for'];
  const firstForwarded = Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(',')[0];
  const ipAddress = (firstForwarded || req.ip || req.socket?.remoteAddress || '').trim();
  const userAgent = String(req.headers['user-agent'] ?? '').slice(0, 500);
  return { ipAddress, userAgent };
}

export function extractBearerToken(req: Request): string {
  const header = req.headers.authorization;
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) {
    return '';
  }
  return header.slice(7).trim();
}
