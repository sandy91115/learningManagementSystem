import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';
import { ScryptHashingAdapter } from '@lokshala/common';
import { CANONICAL_PERMISSIONS, DEFAULT_SYSTEM_ROLES } from '@lokshala/contracts';
import { PrismaClient } from '../generated/prisma';

loadEnv({ path: resolve(__dirname, '../.env') });
loadEnv({ path: resolve(__dirname, '../../../.env') });

const prisma = new PrismaClient();
const hasher = new ScryptHashingAdapter();

async function main(): Promise<void> {
  const permissionIdByKey = new Map<string, number>();

  for (const perm of CANONICAL_PERMISSIONS) {
    const record = await prisma.permission.upsert({
      where: { key: perm.key },
      update: { name: perm.name, group: perm.group, description: perm.description },
      create: {
        key: perm.key,
        name: perm.name,
        group: perm.group,
        description: perm.description,
      },
    });
    permissionIdByKey.set(record.key, record.id);
  }

  let adminRoleId: number | null = null;

  for (const def of DEFAULT_SYSTEM_ROLES) {
    const role = await prisma.role.upsert({
      where: { slug: def.slug },
      update: { isSystem: true, name: def.name, description: def.description },
      create: {
        slug: def.slug,
        name: def.name,
        description: def.description,
        isSystem: true,
      },
      include: { _count: { select: { permissions: true } } },
    });

    if (def.slug === 'admin') {
      adminRoleId = role.id;
    }

    const shouldSync = def.slug === 'admin' || role._count.permissions === 0;
    if (shouldSync) {
      await prisma.permissionRole.deleteMany({ where: { roleId: role.id } });
      const rows = def.permissions
        .map((key) => permissionIdByKey.get(key))
        .filter((id): id is number => id !== undefined)
        .map((permissionId) => ({ roleId: role.id, permissionId }));
      if (rows.length > 0) {
        await prisma.permissionRole.createMany({ data: rows, skipDuplicates: true });
      }
    }
  }

  const adminEmail = (process.env.SEED_ADMIN_EMAIL || 'admin@lokshala.local').toLowerCase().trim();
  const adminName = process.env.SEED_ADMIN_NAME || 'Lokshala Admin';
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'ChangeMe@12345';

  const existingAdmin = await prisma.user.findUnique({ where: { email: adminEmail } });
  if (!existingAdmin) {
    await prisma.user.create({
      data: {
        name: adminName,
        email: adminEmail,
        passwordHash: await hasher.hashPassword(adminPassword),
        role: 'admin',
        roleId: adminRoleId,
        emailVerifiedAt: new Date(),
      },
    });
    console.log(`Seeded Super Admin account: ${adminEmail}`);
  } else {
    console.log(`Super Admin already exists: ${adminEmail}`);
  }

  console.log(
    `Synced ${CANONICAL_PERMISSIONS.length} permissions and ${DEFAULT_SYSTEM_ROLES.length} system roles.`,
  );
}

main()
  .catch((err) => {
    console.error('Auth seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
