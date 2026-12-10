import { Routes } from '@angular/router';
import {
  authGuard,
  guestGuard,
  permissionGuard,
  studioGuard,
} from './core/guards/auth.guards';
import { AdminLayoutComponent } from './layouts/admin-layout.component';
import { PublicLayoutComponent } from './layouts/public-layout.component';
import { HomeComponent } from './pages/home/home.component';

export const routes: Routes = [
  {
    path: '',
    component: PublicLayoutComponent,
    children: [
      { path: '', component: HomeComponent },
      {
        path: 'catalog',
        loadComponent: () => import('./pages/catalog/catalog.component').then((m) => m.CatalogComponent),
      },
      {
        path: 'courses/:slug',
        loadComponent: () => import('./pages/catalog/course-detail.component').then((m) => m.CourseDetailComponent),
      },
      {
        path: 'login',
        canActivate: [guestGuard],
        data: { mode: 'login' },
        loadComponent: () => import('./pages/auth/auth-page.component').then((m) => m.AuthPageComponent),
      },
      {
        path: 'register',
        canActivate: [guestGuard],
        data: { mode: 'register' },
        loadComponent: () => import('./pages/auth/auth-page.component').then((m) => m.AuthPageComponent),
      },
      {
        path: 'forgot-password',
        canActivate: [guestGuard],
        loadComponent: () =>
          import('./pages/auth/forgot-password.component').then((m) => m.ForgotPasswordComponent),
      },
      {
        path: 'reset-password',
        canActivate: [guestGuard],
        loadComponent: () =>
          import('./pages/auth/reset-password.component').then((m) => m.ResetPasswordComponent),
      },
      {
        path: 'auth/callback',
        loadComponent: () =>
          import('./pages/auth/oauth-callback.component').then((m) => m.OAuthCallbackComponent),
      },
      {
        path: 'my-learning',
        canActivate: [authGuard],
        loadComponent: () =>
          import('./pages/portal/my-learning.component').then((m) => m.MyLearningComponent),
      },
      {
        path: 'profile',
        canActivate: [authGuard],
        loadComponent: () => import('./pages/portal/profile.component').then((m) => m.ProfileComponent),
      },
      {
        path: 'notifications',
        canActivate: [authGuard],
        loadComponent: () =>
          import('./pages/portal/notifications.component').then((m) => m.NotificationsComponent),
      },
      {
        path: 'learn/:slug',
        canActivate: [authGuard],
        loadComponent: () =>
          import('./pages/learning/lesson-player.component').then((m) => m.LessonPlayerComponent),
      },
      {
        path: 'learn/:slug/lessons/:lessonId',
        canActivate: [authGuard],
        loadComponent: () =>
          import('./pages/learning/lesson-player.component').then((m) => m.LessonPlayerComponent),
      },
      {
        path: 'attempts/:attemptId',
        canActivate: [authGuard],
        loadComponent: () =>
          import('./pages/learning/quiz-attempt.component').then((m) => m.QuizAttemptComponent),
      },
      {
        path: 'gradebook',
        canActivate: [authGuard],
        loadComponent: () =>
          import('./pages/learning/student-gradebook.component').then((m) => m.StudentGradebookComponent),
      },
      {
        path: 'calendar',
        canActivate: [authGuard],
        loadComponent: () =>
          import('./pages/learning/calendar.component').then((m) => m.CalendarComponent),
      },
      {
        path: 'certificates/:code',
        loadComponent: () =>
          import('./pages/learning/certificate.component').then((m) => m.CertificateComponent),
      },
      {
        path: 'cart',
        canActivate: [authGuard],
        loadComponent: () => import('./pages/commerce/cart.component').then((m) => m.CartComponent),
      },
      {
        path: 'orders',
        canActivate: [authGuard],
        loadComponent: () =>
          import('./pages/commerce/orders-list.component').then((m) => m.OrdersListComponent),
      },
      {
        path: 'orders/:id',
        canActivate: [authGuard],
        loadComponent: () =>
          import('./pages/commerce/order-detail.component').then((m) => m.OrderDetailComponent),
      },
      {
        path: 'bundles',
        loadComponent: () => import('./pages/commerce/bundles.component').then((m) => m.BundlesComponent),
      },
      {
        path: 'bundles/:slug',
        loadComponent: () =>
          import('./pages/commerce/bundle-detail.component').then((m) => m.BundleDetailComponent),
      },
      {
        path: 'bundle-certificates/:code',
        loadComponent: () =>
          import('./pages/commerce/bundle-certificate.component').then((m) => m.BundleCertificateComponent),
      },
      {
        path: 'memberships',
        loadComponent: () =>
          import('./pages/commerce/memberships.component').then((m) => m.MembershipsComponent),
      },
    ],
  },
  {
    path: 'admin',
    component: AdminLayoutComponent,
    canActivate: [studioGuard],
    children: [
      {
        path: '',
        loadComponent: () =>
          import('./pages/admin/admin-dashboard.component').then((m) => m.AdminDashboardComponent),
      },
      {
        path: 'courses',
        canActivate: [permissionGuard('courses.manage')],
        loadComponent: () =>
          import('./pages/admin/admin-courses.component').then((m) => m.AdminCoursesComponent),
      },
      {
        path: 'courses/new',
        canActivate: [permissionGuard('courses.manage')],
        loadComponent: () =>
          import('./pages/admin/admin-course-editor.component').then((m) => m.AdminCourseEditorComponent),
      },
      {
        path: 'courses/:id',
        canActivate: [permissionGuard('courses.manage')],
        loadComponent: () =>
          import('./pages/admin/admin-course-editor.component').then((m) => m.AdminCourseEditorComponent),
      },
      {
        path: 'lessons',
        canActivate: [permissionGuard('lessons.manage')],
        loadComponent: () =>
          import('./pages/admin/admin-lessons.component').then((m) => m.AdminLessonsComponent),
      },
      {
        path: 'quizzes',
        canActivate: [permissionGuard('quizzes.manage')],
        loadComponent: () =>
          import('./pages/admin/admin-quizzes.component').then((m) => m.AdminQuizzesComponent),
      },
      {
        path: 'questions',
        canActivate: [permissionGuard('questions.manage')],
        loadComponent: () =>
          import('./pages/admin/admin-questions.component').then((m) => m.AdminQuestionsComponent),
      },
      {
        path: 'content-bank',
        canActivate: [permissionGuard('content_bank.manage')],
        loadComponent: () =>
          import('./pages/admin/admin-content-bank.component').then((m) => m.AdminContentBankComponent),
      },
      {
        path: 'media',
        canActivate: [permissionGuard('media.manage')],
        loadComponent: () =>
          import('./pages/admin/admin-media.component').then((m) => m.AdminMediaComponent),
      },
      {
        path: 'ai-studio',
        canActivate: [permissionGuard('ai_studio.use')],
        loadComponent: () =>
          import('./pages/admin/admin-ai-studio.component').then((m) => m.AdminAiStudioComponent),
      },
      {
        path: 'taxonomy',
        canActivate: [permissionGuard('taxonomy.manage')],
        loadComponent: () =>
          import('./pages/admin/admin-taxonomy.component').then((m) => m.AdminTaxonomyComponent),
      },
      {
        path: 'roles',
        canActivate: [permissionGuard('roles.manage')],
        loadComponent: () =>
          import('./pages/admin/admin-roles.component').then((m) => m.AdminRolesComponent),
      },
      {
        path: 'logins',
        canActivate: [permissionGuard('students.manage')],
        loadComponent: () =>
          import('./pages/admin/admin-logins.component').then((m) => m.AdminLoginsComponent),
      },
      {
        path: 'integrations',
        canActivate: [permissionGuard('api_tokens.manage')],
        loadComponent: () =>
          import('./pages/admin/admin-api-tokens.component').then((m) => m.AdminApiTokensComponent),
      },
      {
        path: 'assignments',
        canActivate: [permissionGuard('assignments.grade')],
        loadComponent: () =>
          import('./pages/admin/admin-assignments.component').then((m) => m.AdminAssignmentsComponent),
      },
      {
        path: 'quiz-grading',
        canActivate: [permissionGuard('quizzes.grade')],
        loadComponent: () =>
          import('./pages/admin/admin-quiz-grading.component').then((m) => m.AdminQuizGradingComponent),
      },
      {
        path: 'gradebook',
        canActivate: [permissionGuard('gradebook.view')],
        loadComponent: () =>
          import('./pages/admin/admin-gradebook.component').then((m) => m.AdminGradebookComponent),
      },
      {
        path: 'students',
        canActivate: [permissionGuard('students.manage')],
        loadComponent: () =>
          import('./pages/admin/admin-students.component').then((m) => m.AdminStudentsComponent),
      },
      {
        path: 'bundles',
        canActivate: [permissionGuard('bundles.manage')],
        loadComponent: () =>
          import('./pages/admin/admin-bundles.component').then((m) => m.AdminBundlesComponent),
      },
      {
        path: 'memberships',
        canActivate: [permissionGuard('memberships.manage')],
        loadComponent: () =>
          import('./pages/admin/admin-memberships.component').then((m) => m.AdminMembershipsComponent),
      },
      {
        path: 'coupons',
        canActivate: [permissionGuard('coupons.manage')],
        loadComponent: () =>
          import('./pages/admin/admin-coupons.component').then((m) => m.AdminCouponsComponent),
      },
      {
        path: 'orders',
        canActivate: [permissionGuard('orders.manage')],
        loadComponent: () =>
          import('./pages/admin/admin-orders.component').then((m) => m.AdminOrdersComponent),
      },
      {
        path: 'earnings',
        canActivate: [permissionGuard('earnings.view')],
        loadComponent: () =>
          import('./pages/admin/admin-earnings.component').then((m) => m.AdminEarningsComponent),
      },
      {
        path: 'statistics',
        canActivate: [permissionGuard('statistics.view')],
        loadComponent: () =>
          import('./pages/admin/admin-reports.component').then((m) => m.AdminReportsComponent),
      },
      {
        path: 'email-templates',
        canActivate: [permissionGuard('email_templates.manage')],
        loadComponent: () =>
          import('./pages/admin/admin-email-templates.component').then((m) => m.AdminEmailTemplatesComponent),
      },
      {
        path: 'webhooks',
        canActivate: [permissionGuard('webhooks.manage')],
        loadComponent: () =>
          import('./pages/admin/admin-webhooks.component').then((m) => m.AdminWebhooksComponent),
      },
      {
        path: 'settings',
        canActivate: [permissionGuard('settings.manage')],
        loadComponent: () =>
          import('./pages/admin/admin-settings.component').then((m) => m.AdminSettingsComponent),
      },
      {
        path: 'setup',
        canActivate: [permissionGuard('setup.manage')],
        loadComponent: () =>
          import('./pages/admin/admin-setup.component').then((m) => m.AdminSetupComponent),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
