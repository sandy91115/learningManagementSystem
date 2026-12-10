import { describe, expect, it } from 'vitest';
import {
  bucketEnrollmentTrend,
  decryptSecretsJson,
  encryptSecretsJson,
  endpointMatchesEvent,
  isSafeWebhookUrl,
  renderTemplateText,
  resolveDateRange,
  signWebhookPayload,
  stripHeaderCrlf,
} from './domain/engagement.helpers';

describe('engagement domain helpers', () => {
  it('interpolates email template placeholders safely', () => {
    const out = renderTemplateText(
      'Welcome to {{course_title}}, {{student_name}}',
      'Hi {{student_name}}, open {{course_title}} now. Missing: {{other}}',
      { student_name: 'Aarav', course_title: 'NestJS Microservices' },
    );
    expect(out.subject).toBe('Welcome to NestJS Microservices, Aarav');
    expect(out.body).toBe('Hi Aarav, open NestJS Microservices now. Missing: {{other}}');
  });

  it('blocks SSRF private, loopback, link-local, and metadata webhook URLs', () => {
    expect(isSafeWebhookUrl('https://hooks.example.com/lokshala')).toBe(true);
    expect(isSafeWebhookUrl('http://localhost:8080/hook')).toBe(false);
    expect(isSafeWebhookUrl('http://127.0.0.1/hook')).toBe(false);
    expect(isSafeWebhookUrl('http://169.254.169.254/latest/meta-data')).toBe(false);
    expect(isSafeWebhookUrl('http://10.0.0.5/internal')).toBe(false);
    expect(isSafeWebhookUrl('http://192.168.1.10/hook')).toBe(false);
    expect(isSafeWebhookUrl('http://172.16.0.1/hook')).toBe(false);
    expect(isSafeWebhookUrl('http://service.internal/hook')).toBe(false);
    expect(isSafeWebhookUrl('ftp://hooks.example.com/file')).toBe(false);
    expect(isSafeWebhookUrl('http://127.0.0.1:9000/dev', true)).toBe(true);
  });

  it('signs webhook payloads with sha256 prefix and matches event patterns', () => {
    const sig = signWebhookPayload('{"event":"commerce.order.paid"}', 'whsec_test');
    expect(sig.startsWith('sha256=')).toBe(true);
    expect(sig.length).toBe(7 + 64);
    expect(endpointMatchesEvent(['*'], 'commerce.order.paid')).toBe(true);
    expect(endpointMatchesEvent(['commerce.order.paid'], 'commerce.order.paid')).toBe(true);
    expect(endpointMatchesEvent(['commerce.order.paid'], 'course.published')).toBe(false);
  });

  it('encrypts and decrypts integration secrets with AES-256-GCM and rejects tampering', () => {
    const pass = 'unit-test-master-secret-key';
    const blob = encryptSecretsJson({ razorpay_secret: 'rzp_live_abc', mail_password: 'p@ss' }, pass);
    expect(blob.startsWith('v1:')).toBe(true);
    expect(blob).not.toContain('rzp_live_abc');
    expect(decryptSecretsJson(blob, pass)).toEqual({ razorpay_secret: 'rzp_live_abc', mail_password: 'p@ss' });
    expect(decryptSecretsJson(blob, 'wrong-pass')).toEqual({});
    expect(decryptSecretsJson(blob.slice(0, -2) + 'XX', pass)).toEqual({});
  });

  it('buckets multi-month enrollment trends to at most 14 buckets preserving totals', () => {
    const now = new Date('2026-12-10T12:00:00Z');
    const { start, end } = resolveDateRange('90d', undefined, undefined, now);
    const dates = ['2026-09-20T09:00:00Z', '2026-10-15T11:00:00Z', '2026-12-10T08:00:00Z'];
    const buckets = bucketEnrollmentTrend(dates, start, end, 14);
    expect(buckets.length).toBeLessThanOrEqual(14);
    expect(buckets.reduce((s, b) => s + b.total, 0)).toBe(3);
  });

  it('strips CR/LF characters from outbound SMTP header values', () => {
    expect(stripHeaderCrlf('Hello\r\nBcc: attacker@evil.test')).toBe('Hello Bcc: attacker@evil.test');
  });
});
