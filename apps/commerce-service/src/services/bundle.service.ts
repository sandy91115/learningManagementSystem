import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { DomainException } from '@lokshala/common';
import type { ActorContext, BundleCertificateDto, CourseSummaryDto } from '@lokshala/contracts';
import type { Prisma } from '../../generated/prisma';
import { slugify } from '../domain/commerce.helpers';
import { RemoteClientsService } from '../infrastructure/remote-clients.service';
import { PrismaService } from '../prisma.service';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class BundleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly remote: RemoteClientsService,
  ) {}

  async listPublic(viewerUserId: number, search = '') {
    const clean = search.trim();
    const bundles = await this.prisma.courseBundle.findMany({
      where: {
        status: 'published',
        deletedAt: null,
        ...(clean
          ? {
              OR: [
                { title: { contains: clean, mode: 'insensitive' } },
                { summary: { contains: clean, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: { courses: { orderBy: { position: 'asc' } } },
      orderBy: [{ featured: 'desc' }, { id: 'desc' }],
    });

    const allCourseIds = bundles.flatMap((b) => b.courses.map((c) => c.courseId));
    const [courseMap, myEnrollments, states] = await Promise.all([
      this.remote.getCoursesByIds(allCourseIds),
      viewerUserId > 0
        ? this.prisma.bundleEnrollment.findMany({ where: { userId: viewerUserId } })
        : Promise.resolve([]),
      viewerUserId > 0
        ? this.remote.getUserCourseStates(viewerUserId, allCourseIds)
        : Promise.resolve({ enrollments: [], activeCourseIds: [], revokedCourseIds: [], completedCourseIds: [] }),
    ]);

    const enrollMap = new Map(myEnrollments.map((e) => [e.bundleId, e]));
    const completedSet = new Set(states.completedCourseIds);

    return {
      items: bundles.map((b) => this.formatBundle(b, courseMap, enrollMap.get(b.id) ?? null, completedSet)),
    };
  }

  async getPublicBySlug(viewerUserId: number, slug: string) {
    const bundle = await this.prisma.courseBundle.findFirst({
      where: { slug: slug.trim(), status: 'published', deletedAt: null },
      include: { courses: { orderBy: { position: 'asc' } } },
    });
    if (!bundle) throw DomainException.notFound('Course bundle not found.');

    const courseIds = bundle.courses.map((c) => c.courseId);
    const [courseMap, rawEnrollment, states] = await Promise.all([
      this.remote.getCoursesByIds(courseIds),
      viewerUserId > 0
        ? this.prisma.bundleEnrollment.findUnique({
            where: { userId_bundleId: { userId: viewerUserId, bundleId: bundle.id } },
          })
        : Promise.resolve(null),
      viewerUserId > 0
        ? this.remote.getUserCourseStates(viewerUserId, courseIds)
        : Promise.resolve({ enrollments: [], activeCourseIds: [], revokedCourseIds: [], completedCourseIds: [] }),
    ]);

    const completedSet = new Set(states.completedCourseIds);
    const enrollment = rawEnrollment
      ? await this.maybeCompleteBundleEnrollment(rawEnrollment, bundle, courseMap, completedSet)
      : null;

    return {
      bundle: {
        ...this.formatBundle(bundle, courseMap, enrollment, completedSet),
        description: bundle.description,
      },
    };
  }

  async getMyBundles(actor: ActorContext) {
    const enrollments = await this.prisma.bundleEnrollment.findMany({
      where: { userId: actor.userId, status: 'active' },
      include: { bundle: { include: { courses: { orderBy: { position: 'asc' } } } } },
      orderBy: { id: 'desc' },
    });
    const allCourseIds = enrollments.flatMap((e) => e.bundle.courses.map((c) => c.courseId));
    const [courseMap, states] = await Promise.all([
      this.remote.getCoursesByIds(allCourseIds),
      this.remote.getUserCourseStates(actor.userId, allCourseIds),
    ]);
    const completedSet = new Set(states.completedCourseIds);

    const items = [];
    for (const enroll of enrollments) {
      const refreshed = await this.maybeCompleteBundleEnrollment(enroll, enroll.bundle, courseMap, completedSet);
      items.push(this.formatBundle(enroll.bundle, courseMap, refreshed, completedSet));
    }
    return { items };
  }

  async getBundleCertificate(code: string): Promise<{ certificate: BundleCertificateDto }> {
    const clean = code.trim();
    if (!UUID_RE.test(clean)) throw DomainException.notFound('Bundle certificate not found.');

    const enroll = await this.prisma.bundleEnrollment.findUnique({
      where: { certificateCode: clean },
      include: { bundle: { include: { courses: { orderBy: { position: 'asc' } } } } },
    });
    if (!enroll || !enroll.completedAt) {
      throw DomainException.notFound('Bundle certificate not found.');
    }

    const [users, courseMap] = await Promise.all([
      this.remote.getUsersByIds([enroll.userId]),
      this.remote.getCoursesByIds(enroll.bundle.courses.map((c) => c.courseId)),
    ]);
    const user = users.get(enroll.userId);
    const titles = enroll.bundle.courses
      .map((c) => courseMap.get(c.courseId)?.title)
      .filter((t): t is string => Boolean(t));

    return {
      certificate: {
        certificateCode: clean,
        studentName: user?.name ?? `Learner #${enroll.userId}`,
        studentEmail: user?.email ?? '',
        bundleId: enroll.bundle.id,
        bundleTitle: enroll.bundle.title,
        bundleSlug: enroll.bundle.slug,
        courseCount: titles.length,
        courseTitles: titles,
        completedAt: enroll.completedAt.toISOString(),
        verifyPath: `/bundle-certificates/${clean}`,
      },
    };
  }

  async grantBundle(userId: number, bundleId: number) {
    const bundle = await this.prisma.courseBundle.findUnique({
      where: { id: bundleId },
      include: { courses: { orderBy: { position: 'asc' } } },
    });
    if (!bundle) throw DomainException.notFound('Bundle not found.');

    const expiresAt = bundle.accessDays ? new Date(Date.now() + bundle.accessDays * 86_400_000) : null;
    const record = await this.prisma.bundleEnrollment.upsert({
      where: { userId_bundleId: { userId, bundleId } },
      create: { userId, bundleId, status: 'active', expiresAt },
      update: { status: 'active', expiresAt },
    });

    const courseIds = bundle.courses.map((c) => c.courseId);
    const courseMap = await this.remote.getCoursesByIds(courseIds);
    const publishedIds = courseIds.filter((id) => courseMap.get(id)?.status === 'published');
    return { bundleEnrollment: record, publishedCourseIds: publishedIds, expiresAt };
  }

  async revokeBundle(userId: number, bundleId: number) {
    await this.prisma.bundleEnrollment.updateMany({
      where: { userId, bundleId },
      data: { status: 'revoked' },
    });
  }

  async syncBundleCompletionForUser(userId: number, completedCourseId: number): Promise<void> {
    const memberships = await this.prisma.bundleEnrollment.findMany({
      where: {
        userId,
        status: 'active',
        completedAt: null,
        bundle: { deletedAt: null, courses: { some: { courseId: completedCourseId } } },
      },
      include: { bundle: { include: { courses: true } } },
    });
    if (memberships.length === 0) return;

    const allIds = memberships.flatMap((m) => m.bundle.courses.map((c) => c.courseId));
    const [courseMap, states] = await Promise.all([
      this.remote.getCoursesByIds(allIds),
      this.remote.getUserCourseStates(userId, allIds),
    ]);
    const completedSet = new Set(states.completedCourseIds);
    completedSet.add(completedCourseId);

    for (const enroll of memberships) {
      await this.maybeCompleteBundleEnrollment(enroll, enroll.bundle, courseMap, completedSet);
    }
  }

  // ---- Admin ----

  async listAdmin(query: { status?: string; search?: string }) {
    const search = query.search?.trim();
    const where: Prisma.CourseBundleWhereInput = {
      deletedAt: null,
      ...(query.status && query.status !== 'all' ? { status: query.status } : {}),
      ...(search ? { title: { contains: search, mode: 'insensitive' } } : {}),
    };
    const rows = await this.prisma.courseBundle.findMany({
      where,
      include: {
        courses: { orderBy: { position: 'asc' } },
        _count: { select: { enrollments: { where: { status: 'active' } } } },
      },
      orderBy: { id: 'desc' },
    });
    const courseMap = await this.remote.getCoursesByIds(rows.flatMap((r) => r.courses.map((c) => c.courseId)));

    return {
      items: rows.map((b) => ({
        id: b.id,
        title: b.title,
        slug: b.slug,
        summary: b.summary,
        description: b.description,
        price: b.price,
        status: b.status,
        evergreen: b.evergreen,
        accessDays: b.accessDays,
        certificateEnabled: b.certificateEnabled,
        featured: b.featured,
        enrollmentCount: b._count.enrollments,
        courseIds: b.courses.map((c) => c.courseId),
        courses: b.courses.map((c) => ({
          id: c.courseId,
          title: courseMap.get(c.courseId)?.title ?? `Course #${c.courseId}`,
          effectivePrice: courseMap.get(c.courseId)?.effectivePrice ?? 0,
          status: courseMap.get(c.courseId)?.status ?? 'unknown',
        })),
        createdAt: b.createdAt.toISOString(),
      })),
    };
  }

  async create(input: {
    title: string;
    slug?: string;
    summary: string;
    description?: string | null;
    price?: number;
    status?: string;
    evergreen?: boolean;
    accessDays?: number | null;
    certificateEnabled?: boolean;
    featured?: boolean;
    courseIds?: number[];
  }) {
    const title = String(input.title ?? '').trim().slice(0, 180);
    const summary = String(input.summary ?? '').trim().slice(0, 2000);
    if (!title || !summary) {
      throw DomainException.invalidArgument('Bundle title and summary are required.');
    }
    const baseSlug = slugify(input.slug?.trim() || title, 'bundle');
    const slug = await this.uniqueSlug(baseSlug);
    const status = ['draft', 'published', 'archived'].includes(String(input.status)) ? String(input.status) : 'draft';
    const courseIds = [...new Set((input.courseIds ?? []).map(Number).filter((id) => Number.isInteger(id) && id > 0))];

    const created = await this.prisma.courseBundle.create({
      data: {
        title,
        slug,
        summary,
        description: input.description?.trim().slice(0, 15_000) || null,
        price: Math.max(0, Math.trunc(Number(input.price ?? 0) || 0)),
        status,
        evergreen: input.evergreen !== false,
        accessDays: input.accessDays ? Math.max(1, Math.trunc(Number(input.accessDays))) : null,
        certificateEnabled: input.certificateEnabled !== false,
        featured: Boolean(input.featured),
        courses: {
          create: courseIds.map((courseId, position) => ({ courseId, position })),
        },
      },
      include: { courses: true },
    });

    return { bundle: created, message: `Bundle "${created.title}" created.` };
  }

  async update(
    id: number,
    input: Partial<{
      title: string;
      slug: string;
      summary: string;
      description: string | null;
      price: number;
      status: string;
      evergreen: boolean;
      accessDays: number | null;
      certificateEnabled: boolean;
      featured: boolean;
      courseIds: number[];
    }>,
  ) {
    const existing = await this.prisma.courseBundle.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw DomainException.notFound('Bundle not found.');

    const title = input.title !== undefined ? input.title.trim().slice(0, 180) : existing.title;
    const summary = input.summary !== undefined ? input.summary.trim().slice(0, 2000) : existing.summary;
    if (!title || !summary) throw DomainException.invalidArgument('Title and summary cannot be empty.');

    const slug =
      input.slug !== undefined && input.slug.trim() && input.slug.trim() !== existing.slug
        ? await this.uniqueSlug(slugify(input.slug, 'bundle'), id)
        : existing.slug;
    const status =
      input.status !== undefined && ['draft', 'published', 'archived'].includes(input.status)
        ? input.status
        : existing.status;

    const updated = await this.prisma.$transaction(async (tx) => {
      if (Array.isArray(input.courseIds)) {
        const cleanIds = [...new Set(input.courseIds.map(Number).filter((x) => Number.isInteger(x) && x > 0))];
        await tx.courseBundleCourse.deleteMany({ where: { bundleId: id } });
        if (cleanIds.length > 0) {
          await tx.courseBundleCourse.createMany({
            data: cleanIds.map((courseId, position) => ({ bundleId: id, courseId, position })),
          });
        }
      }
      return tx.courseBundle.update({
        where: { id },
        data: {
          title,
          slug,
          summary,
          status,
          ...(input.description !== undefined ? { description: input.description?.trim().slice(0, 15_000) || null } : {}),
          ...(input.price !== undefined ? { price: Math.max(0, Math.trunc(Number(input.price) || 0)) } : {}),
          ...(input.evergreen !== undefined ? { evergreen: Boolean(input.evergreen) } : {}),
          ...(input.accessDays !== undefined
            ? { accessDays: input.accessDays ? Math.max(1, Math.trunc(Number(input.accessDays))) : null }
            : {}),
          ...(input.certificateEnabled !== undefined ? { certificateEnabled: Boolean(input.certificateEnabled) } : {}),
          ...(input.featured !== undefined ? { featured: Boolean(input.featured) } : {}),
        },
        include: { courses: { orderBy: { position: 'asc' } } },
      });
    });

    let synced = 0;
    if (updated.evergreen && updated.status === 'published' && Array.isArray(input.courseIds)) {
      const syncRes = await this.syncEvergreen(updated.id);
      synced = syncRes.added;
    }

    return { bundle: updated, synced, message: synced > 0 ? `Bundle updated and synced ${synced} enrollment(s).` : 'Bundle updated.' };
  }

  async remove(id: number) {
    const existing = await this.prisma.courseBundle.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw DomainException.notFound('Bundle not found.');
    await this.prisma.courseBundle.update({
      where: { id },
      data: { deletedAt: new Date(), status: 'archived' },
    });
    return { success: true, message: `Bundle "${existing.title}" deleted.` };
  }

  async syncEvergreen(bundleId: number) {
    const bundle = await this.prisma.courseBundle.findFirst({
      where: { id: bundleId, deletedAt: null },
      include: { courses: true },
    });
    if (!bundle) throw DomainException.notFound('Bundle not found.');
    if (!bundle.evergreen || bundle.status !== 'published') {
      return { added: 0, message: 'Only published evergreen bundles can be synced.' };
    }

    const courseIds = bundle.courses.map((c) => c.courseId);
    const courseMap = await this.remote.getCoursesByIds(courseIds);
    const publishedIds = courseIds.filter((id) => courseMap.get(id)?.status === 'published');
    if (publishedIds.length === 0) return { added: 0, message: 'No published courses inside bundle.' };

    const activeLearners = await this.prisma.bundleEnrollment.findMany({
      where: {
        bundleId,
        status: 'active',
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
    });

    let added = 0;
    for (const learner of activeLearners) {
      added += await this.remote.provisionEnrollments({
        userId: learner.userId,
        courseIds: publishedIds,
        expiresAt: learner.expiresAt?.toISOString() ?? null,
        onlyMissing: true,
      });
    }
    return { added, message: `Evergreen sync complete: ${added} new course enrollment(s) added.` };
  }

  private async uniqueSlug(base: string, ignoreId?: number): Promise<string> {
    let candidate = base;
    for (let i = 2; i < 50; i++) {
      const clash = await this.prisma.courseBundle.findUnique({ where: { slug: candidate } });
      if (!clash || clash.id === ignoreId) return candidate;
      candidate = `${base}-${i}`;
    }
    return `${base}-${Date.now()}`;
  }

  private async maybeCompleteBundleEnrollment<
    T extends { id: number; status: string; completedAt: Date | null; certificateCode: string | null },
  >(
    enrollment: T,
    bundle: { certificateEnabled: boolean; courses: Array<{ courseId: number }> },
    courseMap: Map<number, CourseSummaryDto>,
    completedSet: Set<number>,
  ): Promise<T> {
    if (enrollment.status !== 'active' || enrollment.completedAt) return enrollment;
    const publishedIds = bundle.courses
      .map((c) => c.courseId)
      .filter((id) => courseMap.get(id)?.status === 'published');
    if (publishedIds.length === 0) return enrollment;
    if (!publishedIds.every((id) => completedSet.has(id))) return enrollment;

    const updated = await this.prisma.bundleEnrollment.update({
      where: { id: enrollment.id },
      data: {
        completedAt: new Date(),
        ...(bundle.certificateEnabled && !enrollment.certificateCode ? { certificateCode: randomUUID() } : {}),
      },
    });
    return { ...enrollment, completedAt: updated.completedAt, certificateCode: updated.certificateCode };
  }

  private formatBundle(
    b: {
      id: number;
      title: string;
      slug: string;
      summary: string;
      price: number;
      evergreen: boolean;
      accessDays: number | null;
      certificateEnabled: boolean;
      featured: boolean;
      courses: Array<{ courseId: number; position: number }>;
    },
    courseMap: Map<number, CourseSummaryDto>,
    enrollment: {
      id: number;
      status: string;
      expiresAt: Date | null;
      completedAt: Date | null;
      certificateCode: string | null;
    } | null,
    completedSet: Set<number>,
  ) {
    const courses = b.courses
      .map((link) => courseMap.get(link.courseId))
      .filter((c): c is CourseSummaryDto => Boolean(c && c.status === 'published'))
      .map((c) => ({
        id: c.id,
        title: c.title,
        slug: c.slug,
        level: c.level,
        coverUrl: c.coverUrl,
        effectivePrice: c.effectivePrice,
        lessonCount: c.lessonCount,
        completed: completedSet.has(c.id),
      }));
    const retailTotal = courses.reduce((sum, c) => sum + c.effectivePrice, 0);
    const completedCount = courses.filter((c) => c.completed).length;
    const isActive =
      enrollment?.status === 'active' &&
      (!enrollment.expiresAt || enrollment.expiresAt.getTime() > Date.now());

    return {
      id: b.id,
      title: b.title,
      slug: b.slug,
      summary: b.summary,
      price: b.price,
      retailTotal,
      savings: Math.max(0, retailTotal - b.price),
      evergreen: b.evergreen,
      accessDays: b.accessDays,
      certificateEnabled: b.certificateEnabled,
      featured: b.featured,
      courseCount: courses.length,
      courses,
      enrolled: isActive,
      enrollment: enrollment
        ? {
            id: enrollment.id,
            status: enrollment.status,
            expiresAt: enrollment.expiresAt?.toISOString() ?? null,
            completedAt: enrollment.completedAt?.toISOString() ?? null,
            certificateCode: enrollment.certificateCode,
            completedCourses: completedCount,
            progressPercent: courses.length > 0 ? Math.round((completedCount / courses.length) * 100) : 0,
          }
        : null,
    };
  }
}
