import { Injectable, Logger } from '@nestjs/common';
import * as net from 'node:net';
import * as tls from 'node:tls';
import { DomainException } from '@lokshala/common';
import { stripHeaderCrlf } from '../domain/engagement.helpers';
import type { IMailerPort, SendMailInput, SendMailResult } from '../domain/mailer.port';

function readSmtpResponse(socket: net.Socket): Promise<string> {
  return new Promise((resolve, reject) => {
    let buffer = '';
    const onData = (chunk: Buffer) => {
      buffer += chunk.toString('utf8');
      const lines = buffer.split('\r\n').filter(Boolean);
      if (lines.length === 0) return;
      const last = lines[lines.length - 1];
      if (/^\d{3} /.test(last)) {
        cleanup();
        resolve(buffer.trim());
      }
    };
    const onErr = (err: Error) => {
      cleanup();
      reject(err);
    };
    const onTimeout = () => {
      cleanup();
      reject(new Error('SMTP connection timed out.'));
    };
    const cleanup = () => {
      socket.off('data', onData);
      socket.off('error', onErr);
      socket.off('timeout', onTimeout);
    };
    socket.on('data', onData);
    socket.on('error', onErr);
    socket.on('timeout', onTimeout);
  });
}

async function sendCommand(socket: net.Socket, cmd: string, expectedPrefixes: string[]): Promise<string> {
  socket.write(`${cmd}\r\n`);
  const resp = await readSmtpResponse(socket);
  if (!expectedPrefixes.some((p) => resp.startsWith(p))) {
    throw new Error(`SMTP error on command: ${resp.slice(0, 200)}`);
  }
  return resp;
}

/**
 * Zero-dependency SMTP client supporting log fallback, plain TCP, STARTTLS (587), and SSL/TLS (465).
 */
@Injectable()
export class SmtpMailerAdapter implements IMailerPort {
  private readonly logger = new Logger(SmtpMailerAdapter.name);

  async send(input: SendMailInput): Promise<SendMailResult> {
    const to = stripHeaderCrlf(input.to);
    const subject = stripHeaderCrlf(input.subject);
    const { config } = input;

    if (config.mailer !== 'smtp' || !config.host.trim()) {
      this.logger.log(`[MAIL:LOG] to=${to} subject="${subject}" body="${input.text.slice(0, 160)}"`);
      return {
        mode: 'log',
        message: `Mailer is in log mode (SMTP host not configured). Logged test email to ${to}.`,
      };
    }

    const fromAddr = stripHeaderCrlf(config.fromAddress || 'no-reply@lokshala.local');
    const fromName = stripHeaderCrlf(config.fromName || 'Lokshala LMS');
    let socket: net.Socket =
      config.scheme === 'ssl'
        ? tls.connect({ host: config.host, port: config.port, servername: config.host, timeout: 10_000 })
        : net.connect({ host: config.host, port: config.port, timeout: 10_000 });

    try {
      await readSmtpResponse(socket);
      await sendCommand(socket, 'EHLO lokshala.local', ['250']);

      if (config.scheme === 'tls') {
        await sendCommand(socket, 'STARTTLS', ['220']);
        socket = await new Promise<tls.TLSSocket>((resolve, reject) => {
          const upgraded = tls.connect(
            { socket, host: config.host, servername: config.host, timeout: 10_000 },
            () => resolve(upgraded),
          );
          upgraded.once('error', reject);
        });
        await sendCommand(socket, 'EHLO lokshala.local', ['250']);
      }

      if (config.username) {
        await sendCommand(socket, 'AUTH LOGIN', ['334']);
        await sendCommand(socket, Buffer.from(config.username, 'utf8').toString('base64'), ['334']);
        await sendCommand(socket, Buffer.from(config.password, 'utf8').toString('base64'), ['235']);
      }

      await sendCommand(socket, `MAIL FROM:<${fromAddr}>`, ['250']);
      await sendCommand(socket, `RCPT TO:<${to}>`, ['250', '251']);
      await sendCommand(socket, 'DATA', ['354']);

      const safeBody = input.text.replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..');
      const mime = [
        `From: "${fromName.replace(/"/g, '')}" <${fromAddr}>`,
        `To: <${to}>`,
        `Subject: ${subject}`,
        `Date: ${new Date().toUTCString()}`,
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=UTF-8',
        '',
        safeBody,
        '.',
      ].join('\r\n');
      await sendCommand(socket, mime, ['250']);
      await sendCommand(socket, 'QUIT', ['221']).catch(() => undefined);

      return { mode: 'smtp', message: `Email delivered to ${to} via ${config.host}:${config.port}.` };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'SMTP delivery failed.';
      throw DomainException.unavailable(msg);
    } finally {
      socket.destroy();
    }
  }
}
