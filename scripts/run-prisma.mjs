import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const action = process.argv[2];
const allowed = new Set(['validate', 'generate', 'push']);
if (!allowed.has(action)) {
  console.error('Usage: node scripts/run-prisma.mjs <validate|generate|push>');
  process.exit(1);
}

const rootDir = resolve(import.meta.dirname, '..');
const rootEnv = resolve(rootDir, '.env');
if (existsSync(rootEnv)) {
  process.loadEnvFile(rootEnv);
}

const services = [
  '@lokshala/auth-service',
  '@lokshala/course-service',
  '@lokshala/learning-service',
  '@lokshala/commerce-service',
  '@lokshala/engagement-service',
];

const isWindows = process.platform === 'win32';
const cmd = isWindows ? 'cmd.exe' : 'pnpm';

for (const pkg of services) {
  console.log(`\n==> [${pkg}] prisma:${action}`);
  const args = isWindows
    ? ['/d', '/s', '/c', `pnpm --filter ${pkg} run prisma:${action}`]
    : ['--filter', pkg, 'run', `prisma:${action}`];
  execFileSync(cmd, args, { cwd: rootDir, env: process.env, stdio: 'inherit' });
}
