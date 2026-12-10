import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * Mirrors C:\xampp\htdocs\lms\app\Http\Middleware\SecurityHeaders.php
 */
export function applySecurityHeaders(
  req: IncomingMessage & { secure?: boolean },
  res: ServerResponse,
  isProduction: boolean,
): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    "frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self' https://api.razorpay.com",
  );
  const proto = req.headers['x-forwarded-proto'];
  if (isProduction && (req.secure || proto === 'https')) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
}
