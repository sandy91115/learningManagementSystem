export interface PermissionDefinition {
  key: string;
  name: string;
  group: string;
  description: string;
}

/**
 * Canonical 29 RBAC permissions mirrored directly from C:\xampp\htdocs\lms\app\Services\RbacService.php.
 */
export const CANONICAL_PERMISSIONS: readonly PermissionDefinition[] = [
  // Workspace & Analytics
  {
    key: 'studio.access',
    name: 'Access Admin Studio',
    group: 'Workspace & Analytics',
    description: 'Open the Studio workspace, dashboard overview, and account profile.',
  },
  {
    key: 'statistics.view',
    name: 'View Statistics & Reports',
    group: 'Workspace & Analytics',
    description: 'View platform analytics and export CSV reports.',
  },
  // Course Studio
  {
    key: 'courses.manage',
    name: 'Manage Courses',
    group: 'Course Studio',
    description: 'Create, edit, publish, duplicate, and export owned or co-instructed courses.',
  },
  {
    key: 'courses.manage_all',
    name: 'Manage All Instructors’ Courses',
    group: 'Course Studio',
    description: 'View, edit, and moderate courses created by any instructor across the platform.',
  },
  {
    key: 'lessons.manage',
    name: 'Manage Lessons & Materials',
    group: 'Course Studio',
    description: 'Create, edit, attach, and delete standalone or course lessons.',
  },
  {
    key: 'quizzes.manage',
    name: 'Manage Quizzes',
    group: 'Course Studio',
    description: 'Create, edit, attach, and delete quizzes and exam rules.',
  },
  {
    key: 'questions.manage',
    name: 'Manage Question Bank',
    group: 'Course Studio',
    description: 'Create, edit, and delete reusable quiz questions.',
  },
  {
    key: 'content_bank.manage',
    name: 'Manage Content Bank',
    group: 'Course Studio',
    description: 'Organize reusable content collections and deploy them into courses.',
  },
  {
    key: 'media.manage',
    name: 'Manage Media Library',
    group: 'Course Studio',
    description: 'Upload, update, and delete course/lesson media assets.',
  },
  {
    key: 'ai_studio.use',
    name: 'Use AI Studio',
    group: 'Course Studio',
    description: 'Generate course outlines, lesson drafts, and quiz questions with AI.',
  },
  {
    key: 'ai_studio.configure',
    name: 'Configure AI Provider',
    group: 'Course Studio',
    description: 'Switch default AI providers and studio settings.',
  },
  // Grading & Revenue
  {
    key: 'assignments.grade',
    name: 'Grade Assignments',
    group: 'Grading & Revenue',
    description: 'Review and grade student assignment submissions.',
  },
  {
    key: 'quizzes.grade',
    name: 'Grade Quiz Attempts',
    group: 'Grading & Revenue',
    description: 'Manually score essay and open-ended quiz attempts.',
  },
  {
    key: 'gradebook.view',
    name: 'View & Export Gradebook',
    group: 'Grading & Revenue',
    description: 'Inspect student progress and export gradebook CSV files.',
  },
  {
    key: 'gradebook.configure',
    name: 'Configure Gradebook Scale',
    group: 'Grading & Revenue',
    description: 'Modify passing thresholds and grading weights.',
  },
  {
    key: 'earnings.view',
    name: 'View Earnings & Request Payouts',
    group: 'Grading & Revenue',
    description: 'Inspect own instructor revenue ledger and submit payout requests.',
  },
  {
    key: 'payouts.manage',
    name: 'Approve Payouts & Commissions',
    group: 'Grading & Revenue',
    description: 'Process instructor withdrawal requests and set commission splits.',
  },
  // Sales & Students
  {
    key: 'students.manage',
    name: 'Manage Students & Enrollments',
    group: 'Sales & Students',
    description: 'Search users, grant single or bulk CSV course access, and revoke enrollments.',
  },
  {
    key: 'bundles.manage',
    name: 'Manage Course Bundles',
    group: 'Sales & Students',
    description: 'Create, edit, and price multi-course bundles.',
  },
  {
    key: 'memberships.manage',
    name: 'Manage Memberships',
    group: 'Sales & Students',
    description: 'Manage recurring membership plans and subscriber statuses.',
  },
  {
    key: 'coupons.manage',
    name: 'Manage Coupons',
    group: 'Sales & Students',
    description: 'Create, update, activate, and delete discount codes.',
  },
  {
    key: 'orders.manage',
    name: 'Manage Orders & Refunds',
    group: 'Sales & Students',
    description: 'Inspect orders, update order status, view invoices, and issue refunds.',
  },
  // System & Setup
  {
    key: 'taxonomy.manage',
    name: 'Manage Categories & Tags',
    group: 'System & Setup',
    description: 'Create, rename, and remove course categories and tags.',
  },
  {
    key: 'email_templates.manage',
    name: 'Manage Email Templates',
    group: 'System & Setup',
    description: 'Customize automated notification templates and trigger reminders.',
  },
  {
    key: 'api_tokens.manage',
    name: 'Manage API Tokens',
    group: 'System & Setup',
    description: 'Issue and revoke REST API personal access tokens.',
  },
  {
    key: 'webhooks.manage',
    name: 'Manage Webhooks',
    group: 'System & Setup',
    description: 'Configure outbound webhook endpoints, secrets, and delivery tests.',
  },
  {
    key: 'settings.manage',
    name: 'Manage Platform Settings',
    group: 'System & Setup',
    description: 'Update site branding, tagline, support email, and currency.',
  },
  {
    key: 'setup.manage',
    name: 'Manage Setup & Live Keys',
    group: 'System & Setup',
    description: 'Configure SMTP, Razorpay, Google & Meta OAuth, AI keys, and Zoom/Meet.',
  },
  {
    key: 'roles.manage',
    name: 'Manage Roles & Permissions',
    group: 'System & Setup',
    description: 'Create custom roles, customize permissions, and assign user roles.',
  },
] as const;

export const ALL_PERMISSION_KEYS: readonly string[] = CANONICAL_PERMISSIONS.map((p) => p.key);

export const VALID_API_TOKEN_ABILITIES = [
  '*',
  'learning:read',
  'learning:write',
  'admin:read',
  'admin:write',
] as const;

export interface SystemRoleDefinition {
  slug: 'admin' | 'instructor' | 'student';
  name: string;
  description: string;
  permissions: readonly string[];
}

export const DEFAULT_SYSTEM_ROLES: readonly SystemRoleDefinition[] = [
  {
    slug: 'admin',
    name: 'Super Admin',
    description: 'Unrestricted access to every Studio module, commerce operation, and security setting.',
    permissions: ALL_PERMISSION_KEYS,
  },
  {
    slug: 'instructor',
    name: 'Instructor',
    description: 'Create and manage own courses, curriculum, grading, analytics, and personal payouts.',
    permissions: [
      'studio.access',
      'statistics.view',
      'courses.manage',
      'lessons.manage',
      'quizzes.manage',
      'questions.manage',
      'content_bank.manage',
      'media.manage',
      'ai_studio.use',
      'assignments.grade',
      'quizzes.grade',
      'gradebook.view',
      'earnings.view',
      'api_tokens.manage',
    ],
  },
  {
    slug: 'student',
    name: 'Student',
    description: 'Learner storefront, enrolled courses, quizzes, assignments, and certificates.',
    permissions: [],
  },
] as const;
