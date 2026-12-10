import { Injectable } from '@nestjs/common';
import { DomainException } from '@lokshala/common';
import type { MessageResponse, TaxonomyItemDto, TaxonomyType } from '@lokshala/contracts';
import { generateUniqueSlug } from '../domain/course.helpers';
import { mapTaxonomyItem } from '../domain/mappers';
import { CatalogCacheService } from '../infrastructure/catalog-cache.service';
import { PrismaService } from '../prisma.service';

@Injectable()
export class TaxonomyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalogCache: CatalogCacheService,
  ) {}

  async list(rawType: string): Promise<{ items: TaxonomyItemDto[] }> {
    const type = this.assertType(rawType);
    const rows =
      type === 'categories'
        ? await this.prisma.category.findMany({
            include: { _count: { select: { courses: true } } },
            orderBy: { name: 'asc' },
          })
        : await this.prisma.tag.findMany({
            include: { _count: { select: { courses: true } } },
            orderBy: { name: 'asc' },
          });

    return { items: rows.map(mapTaxonomyItem) };
  }

  async create(rawType: string, nameInput: string, slugInput?: string): Promise<{ item: TaxonomyItemDto }> {
    const type = this.assertType(rawType);
    const name = nameInput.trim();
    if (name.length < 2 || name.length > 100) {
      throw DomainException.invalidArgument('Name must be between 2 and 100 characters.');
    }

    const base = slugInput?.trim() || name;
    const slug = await generateUniqueSlug(base, type === 'categories' ? 'category' : 'tag', async (candidate) => {
      const found =
        type === 'categories'
          ? await this.prisma.category.findUnique({ where: { slug: candidate }, select: { id: true } })
          : await this.prisma.tag.findUnique({ where: { slug: candidate }, select: { id: true } });
      return Boolean(found);
    });

    const created =
      type === 'categories'
        ? await this.prisma.category.create({
            data: { name, slug },
            include: { _count: { select: { courses: true } } },
          })
        : await this.prisma.tag.create({
            data: { name, slug },
            include: { _count: { select: { courses: true } } },
          });

    await this.catalogCache.invalidate();
    return { item: mapTaxonomyItem(created) };
  }

  async update(
    rawType: string,
    id: number,
    nameInput: string,
    slugInput?: string,
  ): Promise<{ item: TaxonomyItemDto }> {
    const type = this.assertType(rawType);
    const name = nameInput.trim();
    if (name.length < 2 || name.length > 100) {
      throw DomainException.invalidArgument('Name must be between 2 and 100 characters.');
    }

    const existing =
      type === 'categories'
        ? await this.prisma.category.findUnique({ where: { id } })
        : await this.prisma.tag.findUnique({ where: { id } });
    if (!existing) {
      throw DomainException.notFound(`${type === 'categories' ? 'Category' : 'Tag'} not found.`);
    }

    const base = slugInput?.trim() || (existing.name !== name ? name : existing.slug);
    const slug = await generateUniqueSlug(base, existing.slug, async (candidate) => {
      const found =
        type === 'categories'
          ? await this.prisma.category.findFirst({
              where: { slug: candidate, id: { not: id } },
              select: { id: true },
            })
          : await this.prisma.tag.findFirst({
              where: { slug: candidate, id: { not: id } },
              select: { id: true },
            });
      return Boolean(found);
    });

    const updated =
      type === 'categories'
        ? await this.prisma.category.update({
            where: { id },
            data: { name, slug },
            include: { _count: { select: { courses: true } } },
          })
        : await this.prisma.tag.update({
            where: { id },
            data: { name, slug },
            include: { _count: { select: { courses: true } } },
          });

    await this.catalogCache.invalidate();
    return { item: mapTaxonomyItem(updated) };
  }

  async remove(rawType: string, id: number): Promise<MessageResponse> {
    const type = this.assertType(rawType);
    if (type === 'categories') {
      await this.prisma.category.delete({ where: { id } });
    } else {
      await this.prisma.tag.delete({ where: { id } });
    }
    await this.catalogCache.invalidate();
    return {
      success: true,
      message: `${type === 'categories' ? 'Category' : 'Tag'} deleted.`,
    };
  }

  private assertType(raw: string): TaxonomyType {
    const normalized = raw.trim().toLowerCase();
    if (normalized === 'categories' || normalized === 'tags') {
      return normalized;
    }
    throw DomainException.invalidArgument('Taxonomy type must be "categories" or "tags".');
  }
}
