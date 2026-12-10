export const MAILER_PORT_TOKEN = Symbol('MAILER_PORT');

export interface SmtpRuntimeConfig {
  mailer: 'log' | 'smtp';
  host: string;
  port: number;
  scheme: 'tls' | 'ssl' | 'none';
  username: string;
  password: string;
  fromAddress: string;
  fromName: string;
}

export interface SendMailInput {
  to: string;
  subject: string;
  text: string;
  config: SmtpRuntimeConfig;
}

export interface SendMailResult {
  mode: 'log' | 'smtp';
  message: string;
}

export interface IMailerPort {
  send(input: SendMailInput): Promise<SendMailResult>;
}
