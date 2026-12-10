import { Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthStore } from '../core/services/auth.store';

interface NavEntry {
  label: string;
  route: string;
  permission?: string;
  exact?: boolean;
  phase?: string;
}

interface NavGroup {
  title: string;
  items: NavEntry[];
}

const STUDIO_NAV: NavGroup[] = [
  {
    title: 'Workspace & Analytics',
    items: [
      { label: 'Dashboard', route: '/admin', exact: true },
      { label: 'Statistics & Reports', route: '/admin/statistics', permission: 'statistics.view' },
    ],
  },
  {
    title: 'Course Studio',
    items: [
      { label: 'Courses', route: '/admin/courses', permission: 'courses.manage' },
      { label: 'Lesson Library', route: '/admin/lessons', permission: 'lessons.manage' },
      { label: 'Quiz Library', route: '/admin/quizzes', permission: 'quizzes.manage' },
      { label: 'Question Bank', route: '/admin/questions', permission: 'questions.manage' },
      { label: 'Content Bank', route: '/admin/content-bank', permission: 'content_bank.manage' },
      { label: 'Media Library', route: '/admin/media', permission: 'media.manage' },
      { label: 'AI Studio', route: '/admin/ai-studio', permission: 'ai_studio.use' },
    ],
  },
  {
    title: 'Grading & Revenue',
    items: [
      { label: 'Assignments', route: '/admin/assignments', permission: 'assignments.grade' },
      { label: 'Quiz Grading', route: '/admin/quiz-grading', permission: 'quizzes.grade' },
      { label: 'Gradebook', route: '/admin/gradebook', permission: 'gradebook.view' },
      { label: 'Earnings & Payouts', route: '/admin/earnings', permission: 'earnings.view' },
    ],
  },
  {
    title: 'Sales & Students',
    items: [
      { label: 'Students & Enrollments', route: '/admin/students', permission: 'students.manage' },
      { label: 'Login Activity', route: '/admin/logins', permission: 'students.manage' },
      { label: 'Course Bundles', route: '/admin/bundles', permission: 'bundles.manage' },
      { label: 'Memberships', route: '/admin/memberships', permission: 'memberships.manage' },
      { label: 'Coupons', route: '/admin/coupons', permission: 'coupons.manage' },
      { label: 'Orders & Refunds', route: '/admin/orders', permission: 'orders.manage' },
    ],
  },
  {
    title: 'System & Setup',
    items: [
      { label: 'Roles & Permissions', route: '/admin/roles', permission: 'roles.manage' },
      { label: 'API Tokens', route: '/admin/integrations', permission: 'api_tokens.manage' },
      { label: 'Outbound Webhooks', route: '/admin/webhooks', permission: 'webhooks.manage' },
      { label: 'Categories & Tags', route: '/admin/taxonomy', permission: 'taxonomy.manage' },
      { label: 'Email Templates', route: '/admin/email-templates', permission: 'email_templates.manage' },
      { label: 'Settings', route: '/admin/settings', permission: 'settings.manage' },
      { label: 'Setup & Live Keys', route: '/admin/setup', permission: 'setup.manage' },
    ],
  },
];

@Component({
  selector: 'app-admin-layout',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  template: `
    <div class="flex min-h-screen bg-slate-50 dark:bg-slate-950">
      <aside class="hidden w-64 shrink-0 flex-col bg-slate-950 text-slate-300 lg:flex">
        <div class="flex h-16 items-center gap-2.5 border-b border-white/10 px-5">
          <span class="brand-mark">L</span>
          <div>
            <span class="block text-sm font-bold text-white">Lokshala Studio</span>
            <span class="block text-[10px] uppercase tracking-[0.12em] text-violet-300">
              {{ auth.user()?.roleName || 'Admin' }}
            </span>
          </div>
        </div>

        <nav class="flex-1 overflow-y-auto px-3 py-4">
          @for (group of visibleGroups(); track group.title) {
            <div class="mb-5">
              <p class="mb-1.5 px-3 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                {{ group.title }}
              </p>
              @for (item of group.items; track item.route) {
                <a
                  [routerLink]="item.route"
                  [routerLinkActiveOptions]="{ exact: !!item.exact }"
                  routerLinkActive="bg-violet-500/20 text-violet-200"
                  class="mb-0.5 flex items-center justify-between rounded-lg px-3 py-2 text-[13px] font-medium transition hover:bg-white/5 hover:text-white"
                >
                  <span>{{ item.label }}</span>
                  @if (item.phase) {
                    <span class="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-slate-400">
                      {{ item.phase }}
                    </span>
                  }
                </a>
              }
            </div>
          }
        </nav>

        <div class="border-t border-white/10 p-4 text-xs">
          <p class="truncate font-semibold text-white">{{ auth.user()?.name }}</p>
          <p class="truncate text-slate-400">{{ auth.user()?.email }}</p>
          <div class="mt-3 flex gap-2">
            <a
              routerLink="/"
              class="flex-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-center font-semibold text-slate-200 hover:bg-white/15"
            >
              Storefront
            </a>
            <button
              type="button"
              (click)="auth.logout()"
              class="flex-1 rounded-lg bg-rose-500/20 px-2.5 py-1.5 font-semibold text-rose-200 hover:bg-rose-500/30"
            >
              Sign out
            </button>
          </div>
        </div>
      </aside>

      <div class="flex min-w-0 flex-1 flex-col">
        <header
          class="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <div class="flex items-center gap-3">
            <a routerLink="/admin" class="text-sm font-bold text-slate-900 lg:hidden dark:text-white">
              Lokshala Studio
            </a>
            <span class="badge badge-ok">All 5 Microservices Live · Full Platform</span>
          </div>
          <div class="flex items-center gap-2.5">
            <button
              type="button"
              (click)="auth.toggleDarkMode()"
              class="btn-secondary !px-3 !py-1.5 !text-xs"
            >
              {{ auth.darkMode() ? 'Light' : 'Dark' }}
            </button>
            <a routerLink="/profile" class="btn-secondary !px-3 !py-1.5 !text-xs">My Profile</a>
          </div>
        </header>

        <main class="mx-auto w-full max-w-6xl flex-1 p-5 sm:p-8">
          <router-outlet />
        </main>
      </div>
    </div>
  `,
})
export class AdminLayoutComponent {
  readonly auth = inject(AuthStore);

  readonly visibleGroups = computed(() =>
    STUDIO_NAV.map((group) => ({
      ...group,
      items: group.items.filter(
        (item) => !item.permission || this.auth.hasPermission(item.permission),
      ),
    })).filter((group) => group.items.length > 0),
  );
}
