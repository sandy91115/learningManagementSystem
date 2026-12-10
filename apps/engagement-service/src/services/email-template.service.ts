import { Injectable } from '@nestjs/common';
import { DomainException } from '@lokshala/common';
import { DEFAULT_EMAIL_TEMPLATES, renderTemplateText } from '../domain/engagement.helpers';
import { PrismaService } from '../prisma.service';

@Injectable()
export class EmailTemplateService {
  private readonly defaultMap = new Map(DEFAULT_EMAIL_TEMPLATES.map((t) => [t.key, t]));

  constructor(private readonly prisma: PrismaService) {}

  async listAll() {
    const stored = await this.prisma.emailTemplate.findMany();
    const byKey = new Map(stored.map((s) => [s.key, s]));
    return {
      items: DEFAULT_EMAIL_TEMPLATES.map((def) => {
        const custom = byKey.get(def.key);
        return {
          key: def.key,
          name: custom?.name ?? def.name,
          subject: custom?.subject ?? def.subject,
          body: custom?.body ?? def.body,
          enabled: custom ? custom.enabled : true,
          customized: Boolean(custom),
          variables: def.variables,
          updatedAt: custom?.updatedAt.toISOString() ?? null,
        };
      }),
    };
  }

  async update(key: string, input: { name?: string; subject: string; body: string; enabled?: boolean }) {
    const def = this.defaultMap.get(key);
    if (!def) throw DomainException.notFound(`Unknown email template "${key}".`);
    const subject = String(input.subject ?? '').trim().slice(0, 240);
    const body = String(input.body ?? '').trim().slice(0, 10_000);
    if (!subject || !body) throw DomainException.invalidArgument('Subject and body are required.');

    const saved = await this.prisma.emailTemplate.upsert({
      where: { key },
      create: {
        key,
        name: input.name?.trim().slice(0, 140) || def.name,
        subject,
        body,
        enabled: input.enabled !== false,
      },
      update: {
        name: input.name?.trim().slice(0, 140) || def.name,
        subject,
        body,
        ...(input.enabled !== undefined ? { enabled: Boolean(input.enabled) } : {}),
      },
    });
    return { template: saved, message: `Template "${saved.name}" saved.` };
  }

  async reset(key: string) {
    if (!this.defaultMap.has(key)) throw DomainException.notFound(`Unknown email template "${key}".`);
    await this.prisma.emailTemplate.deleteMany({ where: { key } });
    return { success: true, message: 'Template restored to default copy.' };
  }

  async render(key: string, variables: Record<string, string | number | null | undefined> = {}) {
    const def = this.defaultMap.get(key) ?? { subject: 'Learning update', body: '' };
    const custom = await this.prisma.emailTemplate.findUnique({ where: { key } });
    const enabled = custom ? custom.enabled : true;
    const rendered = renderTemplateText(custom?.subject ?? def.subject, custom?.body ?? def.body, variables);
    return { enabled, ...rendered };
  }
}
