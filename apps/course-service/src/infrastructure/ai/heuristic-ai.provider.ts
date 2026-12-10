import type {
  GeneratedLessonDto,
  GeneratedOutlineDto,
  GeneratedQuizDto,
} from '@lokshala/contracts';
import type {
  IAiProvider,
  LessonPromptInput,
  OutlinePromptInput,
  QuizPromptInput,
} from '../../domain/ports';

type DomainKind = 'tech' | 'marketing' | 'design' | 'general';

const BLUEPRINTS: Record<DomainKind, Array<[string, string[]]>> = {
  tech: [
    ['Foundations & Architecture', ['Core Mental Models', 'Environment & Tooling Setup', 'Building Your First Module']],
    ['Core Implementation Patterns', ['Domain Modeling & State', 'Error Handling & Validation', 'Working with Persistent Data']],
    ['APIs, Integration & Security', ['Service Contracts & Protocols', 'Authentication & Access Control', 'Caching & Async Messaging']],
    ['Testing & Quality Assurance', ['Unit Testing Core Logic', 'Integration & Edge Cases', 'Debugging & Profiling']],
    ['Performance & Scaling', ['Latency & Throughput Analysis', 'Concurrency & Resilience', 'Observability Essentials']],
    ['Production Deployment', ['Containers & Configuration', 'CI/CD Pipeline Basics', 'Zero-Downtime Releases']],
    ['Advanced Case Studies', ['Refactoring Legacy Code', 'Trade-Off Reviews', 'Extending with Plugins']],
    ['Capstone Workshop', ['Capstone Scoping & Design', 'End-to-End Implementation', 'Final Review & Portfolio Prep']],
  ],
  marketing: [
    ['Strategy & Positioning', ['Understanding Customer Pain Points', 'Value Proposition Canvas', 'Defining North-Star KPIs']],
    ['Audience & Channel Mapping', ['Buyer Personas & Journeys', 'Organic vs Paid Channels', 'Competitive Teardown']],
    ['Messaging & Content Engine', ['High-Clarity Copywriting', 'Content Pillars & Calendar', 'Repurposing Across Formats']],
    ['Acquisition & Campaigns', ['Launching Your First Funnel', 'Landing Page Optimization', 'Targeting & Budgeting']],
    ['Retention & Lifecycle', ['Onboarding Sequences', 'Email Automation Plays', 'Community-Led Growth']],
    ['Analytics & Attribution', ['Tracking Events Cleanly', 'Reading Cohort Retention', 'Experimentation Framework']],
    ['Scaling What Works', ['Creative Iteration Loops', 'Partnership Plays', 'Budget Allocation']],
    ['Capstone Campaign Plan', ['Full-Funnel Blueprint', 'Asset Production Checklist', 'Executive Pitch Walkthrough']],
  ],
  design: [
    ['Visual Foundations', ['User Problems & Framing', 'Hierarchy & Rhythm', 'Typography & Color Contrast']],
    ['Layout & Wireframing', ['Information Architecture', 'Low-Fidelity Explorations', 'Responsive Grid Systems']],
    ['Design Systems', ['Tokens & Naming Rules', 'Reusable Component States', 'Accessibility by Default']],
    ['Interaction & Prototyping', ['Micro-Interactions & Motion', 'Flow Prototyping', 'Edge & Empty States']],
    ['User Testing & Critique', ['Planning Quick Usability Tests', 'Synthesizing Insights', 'Structured Design Critiques']],
    ['Developer Handoff', ['Clean Specs & Constraints', 'Responsive QA Walkthrough', 'Documenting Decisions']],
    ['Domain Deep Dive', ['Dashboard & Data Density', 'Forms & Friction Reduction', 'Mobile Navigation Patterns']],
    ['Capstone Case Study', ['End-to-End Redesign Brief', 'Polishing Key Screens', 'Presenting Design Rationale']],
  ],
  general: [
    ['Core Foundations', ['Key Concepts & Vocabulary', 'How Everything Fits Together', 'Setting Clear Learning Goals']],
    ['Essential Frameworks', ['Step-by-Step Core Method', 'Guided Starter Walkthrough', 'Avoiding Common Pitfalls']],
    ['Applied Practice', ['Real-World Scenario Analysis', 'Decision Checklists', 'Structured Practice Lab']],
    ['Intermediate Workflows', ['Handling Complex Cases', 'Improving Speed & Consistency', 'Quality Review Rubric']],
    ['Collaboration & Review', ['Communicating Outcomes Clearly', 'Incorporating Feedback', 'Building Repeatable SOPs']],
    ['Measurement & Iteration', ['Tracking Meaningful Progress', 'Diagnosing Bottlenecks', 'Continuous Improvement Loop']],
    ['Advanced Mastery', ['Nuanced Trade-Offs', 'Adapting Across Contexts', 'Expert Patterns']],
    ['Capstone Project', ['Scoping Your Final Project', 'Executing the Deliverable', 'Self-Audit & Next Steps']],
  ],
};

function detectDomain(text: string): DomainKind {
  const lower = text.toLowerCase();
  if (/(code|angular|nest|react|node|prisma|sql|api|micro|python|java|docker|cloud|devops|typescript|grpc|redis|web|software|ai)/.test(lower)) {
    return 'tech';
  }
  if (/(market|seo|ads|funnel|copy|growth|brand|sales|social media|email campaign)/.test(lower)) {
    return 'marketing';
  }
  if (/(design|ui|ux|figma|typography|wireframe|prototype|layout|accessibility)/.test(lower)) {
    return 'design';
  }
  return 'general';
}

function titleCase(raw: string): string {
  return raw
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Mirrors C:\xampp\htdocs\lms\app\Services\AiStudioService offline heuristic fallback.
 */
export class HeuristicAiProvider implements IAiProvider {
  readonly key = 'heuristic';
  readonly displayName = 'Built-in Heuristic Studio';

  isConfigured(): boolean {
    return true;
  }

  async generateOutline(input: OutlinePromptInput): Promise<GeneratedOutlineDto> {
    const topic = titleCase(input.topic);
    const modules = Math.max(2, Math.min(8, input.modules || 4));
    const audience = input.audience.trim();
    const audienceSuffix = audience ? ` for ${audience}` : '';
    const domain = detectDomain(`${topic} ${audience}`);
    const blueprint = BLUEPRINTS[domain];

    const sections = Array.from({ length: modules }, (_, i) => {
      const [sectionTitle, lessons] = blueprint[i % blueprint.length];
      return {
        title: `Module ${i + 1}: ${sectionTitle}`,
        lessons: lessons.map((lessonTitle, idx) => ({
          title: `${lessonTitle} — ${topic}`,
          durationMinutes: 12 + idx * 5,
          summary: `Actionable walkthrough of ${lessonTitle} applied directly to ${topic}.`,
        })),
      };
    });

    const levelLabel = titleCase(input.level);
    return {
      provider: this.key,
      title: `${topic}: Complete ${levelLabel} Guide`,
      summary: `Master ${topic} step by step${audienceSuffix} across ${modules} structured modules, guided exercises, and a practical capstone.`,
      description:
        `This ${input.level}-level course takes you from core foundations to confident, real-world execution in ${topic}.\n\n` +
        `What you will accomplish:\n` +
        `- Build clear mental models and repeatable workflows\n` +
        `- Practice with guided exercises grounded in realistic scenarios\n` +
        `- Complete a capstone deliverable ready for immediate use`,
      level: input.level,
      targetAudience: audience || `${levelLabel} learners looking to apply ${topic} confidently in real projects.`,
      requirements:
        input.level === 'beginner'
          ? 'No prior specialist background required — just curiosity and steady practice.'
          : `Foundational familiarity with ${topic} concepts is recommended.`,
      keyFeatures: `${modules} structured modules\n${modules * 3} practical video/text lessons\nActionable exercises & checklists\nCertificate of completion`,
      sections,
    };
  }

  async generateLesson(input: LessonPromptInput): Promise<GeneratedLessonDto> {
    const title = titleCase(input.title);
    const tone = input.tone.trim() || 'practical';
    const objectives = input.objectives
      .split(/[\r\n,]+/)
      .map((line) => line.trim())
      .filter(Boolean);
    const bulletLines = (
      objectives.length > 0
        ? objectives
        : [
            `Understand the core principles behind ${title}`,
            `Apply ${title} step by step in a realistic scenario`,
            'Recognize and prevent the most common mistakes',
          ]
    )
      .map((line) => `- ${line}`)
      .join('\n');

    const content = [
      '## Learning Objectives',
      bulletLines,
      '',
      '## Core Concept Overview',
      `In this lesson on **${title}**, we take a ${tone} approach so you connect fundamentals directly to day-to-day execution. Start by clarifying the outcome, decomposing the workflow into focused steps, and verifying each milestone early.`,
      '',
      '## Step-by-Step Walkthrough',
      '1. **Frame the goal & prerequisites:** Confirm inputs, constraints, and expected behavior before starting.',
      '2. **Execute incrementally:** Build the core output in small, verifiable stages following clean conventions.',
      '3. **Verify edge cases:** Check boundary conditions, clarity, and maintainability before moving ahead.',
      '',
      '## Hands-On Practice Exercise',
      `Spend 10 minutes applying **${title}** to a focused real-world scenario:`,
      '- Produce a clean first version without over-scoping.',
      '- Document one trade-off or key design choice you made.',
      '- Capture any open question to discuss in Lesson Q&A.',
      '',
      '## Key Takeaways',
      '- Keep workflows modular, explicit, and easy to verify.',
      '- Validate assumptions early on realistic examples.',
      '- Review this checklist before advancing to the next lesson.',
    ].join('\n');

    return {
      provider: this.key,
      title,
      durationMinutes: 15,
      content,
    };
  }

  async generateQuiz(input: QuizPromptInput): Promise<GeneratedQuizDto> {
    const topic = titleCase(input.topic);
    const count = Math.max(1, Math.min(15, input.count || 5));
    const templates = [
      (n: number) => ({
        prompt: `(${n}) Which practice is most effective when applying ${topic} in a production workflow?`,
        type: 'single' as const,
        options: [
          'Breaking work into modular, verifiable steps with clear contracts',
          'Skipping validation until final delivery',
          'Combining unrelated responsibilities into a single unit',
          'Avoiding documentation and repeatable checklists',
        ],
        correctAnswers: ['Breaking work into modular, verifiable steps with clear contracts'],
        hint: `Think about maintainability and reliability in ${topic}.`,
        explanation: `Clear boundaries and incremental verification reduce risk and make ${topic} easier to evolve.`,
        points: 1,
      }),
      (n: number) => ({
        prompt: `(${n}) True or False: Validating assumptions early with small examples lowers rework cost when learning ${topic}.`,
        type: 'boolean' as const,
        options: ['True', 'False'],
        correctAnswers: ['True'],
        hint: 'Consider how feedback loops catch gaps sooner.',
        explanation: 'Short feedback loops surface misunderstandings before complexity compounds.',
        points: 1,
      }),
      (n: number) => ({
        prompt: `(${n}) Select all habits that strengthen mastery of ${topic}.`,
        type: 'multiple' as const,
        options: [
          'Practicing on realistic end-to-end scenarios',
          'Reviewing edge cases and trade-offs',
          'Memorizing definitions without applying them',
          'Iterating using structured feedback',
        ],
        correctAnswers: [
          'Practicing on realistic end-to-end scenarios',
          'Reviewing edge cases and trade-offs',
          'Iterating using structured feedback',
        ],
        hint: 'Three options describe active, applied learning.',
        explanation: 'Active application, boundary checking, and feedback drive lasting skill transfer.',
        points: 2,
      }),
      (n: number) => ({
        prompt: `(${n}) What should be checked first before optimizing an existing ${topic} workflow?`,
        type: 'single' as const,
        options: [
          'Baseline metrics and the primary bottleneck',
          'Unrelated cosmetic preferences',
          'Rewriting everything from scratch immediately',
          'Removing automated verification steps',
        ],
        correctAnswers: ['Baseline metrics and the primary bottleneck'],
        hint: 'Measure before tuning.',
        explanation: 'Starting from baseline evidence keeps effort focused on changes with real impact.',
        points: 1,
      }),
    ];

    const questions = Array.from({ length: count }, (_, idx) =>
      templates[idx % templates.length](idx + 1),
    );

    return {
      provider: this.key,
      title: `${topic} — Knowledge Check (${titleCase(input.difficulty || 'intermediate')})`,
      description: `Auto-generated ${count}-question assessment covering core principles and applied decision-making in ${topic}.`,
      passPercent: 70,
      durationMinutes: Math.max(5, count * 2),
      questions,
    };
  }
}
