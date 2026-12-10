import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';
import { isIP } from 'node:net';
import { DomainException } from '@lokshala/common';
import { EVENT_ROUTING_KEYS, type ActorContext, type JsonPayload } from '@lokshala/contracts';

export interface EmailTemplateDefault {
  key: string;
  name: string;
  subject: string;
  body: string;
  variables: string[];
}

export const DEFAULT_EMAIL_TEMPLATES: readonly EmailTemplateDefault[] = [
  {
    key: 'live_session_reminder',
    name: 'Live Session Reminder (24h)',
    subject: 'Reminder: {{session_title}} starts {{starts_at}}',
    body: 'Hi {{student_name}}, your live class "{{session_title}}" for {{course_title}} starts on {{starts_at}}. Join using the session link in your learning space.',
    variables: ['student_name', 'course_title', 'session_title', 'starts_at', 'join_url'],
  },
  {
    key: 'assignment_due_reminder',
    name: 'Assignment Deadline Reminder (24h)',
    subject: 'Due soon: {{assignment_title}} ({{course_title}})',
    body: 'Hi {{student_name}}, your assignment "{{assignment_title}}" in {{course_title}} is due on {{due_at}}. Submit your work before the deadline.',
    variables: ['student_name', 'course_title', 'assignment_title', 'due_at'],
  },
  {
    key: 'course_expiry_reminder',
    name: 'Course Access Expiring (3 days)',
    subject: 'Access ending soon: {{course_title}}',
    body: 'Hi {{student_name}}, your access to {{course_title}} expires on {{expires_at}}. Complete remaining lessons and download your certificate before access closes.',
    variables: ['student_name', 'course_title', 'expires_at'],
  },
  {
    key: 'enrollment_welcome',
    name: 'Course Enrollment Welcome',
    subject: 'You are enrolled: {{course_title}}',
    body: 'Welcome {{student_name}}! Your course {{course_title}} is ready in your learning space.',
    variables: ['student_name', 'course_title'],
  },
  {
    key: 'course_completed',
    name: 'Course Completion & Certificate',
    subject: 'Course completed: {{course_title}}',
    body: 'Congratulations {{student_name}} on completing {{course_title}}! Open your learning space to download your certificate.',
    variables: ['student_name', 'course_title'],
  },
  {
    key: 'quiz_graded',
    name: 'Subjective Quiz Graded',
    subject: 'Quiz graded: {{quiz_title}}',
    body: 'Hi {{student_name}}, your instructor graded {{quiz_title}}. Final score: {{score}}% ({{result}}).',
    variables: ['student_name', 'quiz_title', 'score', 'result'],
  },
];

export const WEBHOOK_EVENT_CATALOG: readonly string[] = [
  '*',
  EVENT_ROUTING_KEYS.USER_REGISTERED,
  EVENT_ROUTING_KEYS.COURSE_PUBLISHED,
  EVENT_ROUTING_KEYS.ENROLLMENT_CREATED,
  EVENT_ROUTING_KEYS.COURSE_COMPLETED,
  EVENT_ROUTING_KEYS.SUBMISSION_GRADED,
  EVENT_ROUTING_KEYS.LIVE_SESSION_SCHEDULED,
  EVENT_ROUTING_KEYS.ORDER_PAID,
  EVENT_ROUTING_KEYS.ORDER_REFUNDED,
  EVENT_ROUTING_KEYS.SUBSCRIPTION_UPDATED,
  EVENT_ROUTING_KEYS.PAYOUT_PROCESSED,
];

export function normalizeActor(actor?: Partial<ActorContext>): ActorContext {
  const userId = Number(actor?.userId ?? 0);
  if (!Number.isInteger(userId) || userId <= 0) {
    throw DomainException.unauthenticated('Authentication required.');
  }
  return { userId, canManageAll: Boolean(actor?.canManageAll) };
}

export function parseJsonPayload<T = Record<string, unknown>>(json?: string): T {
  if (!json || !json.trim()) return {} as T;
  try {
    return JSON.parse(json) as T;
  } catch {
    throw DomainException.invalidArgument('Invalid JSON payload.');
  }
}

export function toJsonPayload(value: unknown): JsonPayload {
  return {
    json: JSON.stringify(value, (_k, v) => (typeof v === 'bigint' ? Number(v) : v)),
  };
}

export function renderTemplateText(
  subject: string,
  body: string,
  variables: Record<string, string | number | null | undefined>,
): { subject: string; body: string } {
  let outSubject = subject;
  let outBody = body;
  for (const [key, raw] of Object.entries(variables)) {
    const needle = `{{${key}}}`;
    const value = raw === null || raw === undefined ? '' : String(raw);
    outSubject = outSubject.split(needle).join(value);
    outBody = outBody.split(needle).join(value);
  }
  return { subject: outSubject, body: outBody };
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.replace(/^\[|\]$/g, '').toLowerCase();
  if (clean.includes(':')) {
    return (
      clean === '::1' ||
      clean === '::' ||
      clean.startsWith('fc') ||
      clean.startsWith('fd') ||
      clean.startsWith('fe80') ||
      clean.startsWith('::ffff:127.') ||
      clean.startsWith('::ffff:10.') ||
      clean.startsWith('::ffff:192.168.') ||
      clean.startsWith('::ffff:169.254.')
    );
  }
  const parts = clean.split('.').map(Number);
  if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) return true;
  const [a, b] = parts;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) ||
    a >= 224
  );
}

export function isSafeWebhookUrl(rawUrl: string, allowPrivateIps = false): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return false;
  if (allowPrivateIps) return true;
  if (
    host === 'localhost' ||
    host === 'metadata.google.internal' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return false;
  }
  if (isIP(host) !== 0) {
    return !isPrivateOrReservedIp(host);
  }
  return true;
}

export function signWebhookPayload(jsonBody: string, secret: string): string {
  return `sha256=${createHmac('sha256', secret).update(jsonBody, 'utf8').digest('hex')}`;
}

export function endpointMatchesEvent(subscribedEvents: unknown, event: string): boolean {
  if (!Array.isArray(subscribedEvents)) return false;
  return subscribedEvents.includes('*') || subscribedEvents.includes(event);
}

function deriveAesKey(passphrase: string): Buffer {
  return createHash('sha256').update(passphrase, 'utf8').digest();
}

export function encryptSecretsJson(secrets: Record<string, string>, passphrase: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', deriveAesKey(passphrase), iv);
  const plaintext = Buffer.from(JSON.stringify(secrets), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptSecretsJson(blob: string | null | undefined, passphrase: string): Record<string, string> {
  if (!blob || !blob.startsWith('v1:')) return {};
  const parts = blob.split(':');
  if (parts.length !== 4) return {};
  try {
    const iv = Buffer.from(parts[1], 'base64');
    const tag = Buffer.from(parts[2], 'base64');
    const data = Buffer.from(parts[3], 'base64');
    const decipher = createDecipheriv('aes-256-gcm', deriveAesKey(passphrase), iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(plain) as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v.trim()) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

export function resolveDateRange(
  range: string,
  from?: string,
  to?: string,
  now = new Date(),
): { range: string; start: Date; end: Date } {
  const endOfDay = (d: Date) =>
    new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 23, 59, 59, 999));
  const startOfDay = (d: Date) =>
    new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0, 0));

  if (range === 'custom' && from && to) {
    const s = new Date(from);
    const e = new Date(to);
    if (!Number.isNaN(s.getTime()) && !Number.isNaN(e.getTime()) && s <= e) {
      return { range: 'custom', start: startOfDay(s), end: endOfDay(e) };
    }
  }

  const daysBack = range === '30d' ? 29 : range === '90d' ? 89 : range === '365d' ? 364 : 6;
  const normalizedRange = range === '30d' || range === '90d' || range === '365d' ? range : '7d';
  const start = startOfDay(new Date(now.getTime() - daysBack * 86_400_000));
  return { range: normalizedRange, start, end: endOfDay(now) };
}

export interface TrendBucket {
  label: string;
  date: string;
  total: number;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function bucketEnrollmentTrend(
  isoDates: string[],
  start: Date,
  end: Date,
  maxBuckets = 14,
): TrendBucket[] {
  const counts = new Map<string, number>();
  for (const iso of isoDates) {
    const day = iso.slice(0, 10);
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  const dayMs = 86_400_000;
  const startMs = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate());
  const endMs = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate());
  const totalDays = Math.max(1, Math.floor((endMs - startMs) / dayMs) + 1);
  const bucketDays = Math.max(1, Math.ceil(totalDays / maxBuckets));

  const buckets: TrendBucket[] = [];
  for (let cur = startMs; cur <= endMs; cur += bucketDays * dayMs) {
    const bucketEnd = Math.min(endMs, cur + (bucketDays - 1) * dayMs);
    let total = 0;
    for (let d = cur; d <= bucketEnd; d += dayMs) {
      const key = new Date(d).toISOString().slice(0, 10);
      total += counts.get(key) ?? 0;
    }
    const dt = new Date(cur);
    const shortDate = `${String(dt.getUTCDate()).padStart(2, '0')} ${MONTHS[dt.getUTCMonth()]}`;
    buckets.push({
      label: bucketDays === 1 ? WEEKDAYS[dt.getUTCDay()] : shortDate,
      date: shortDate,
      total,
    });
  }
  return buckets;
}

export function stripHeaderCrlf(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}
