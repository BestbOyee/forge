import Link from "next/link";
import { ArrowRight, Bot, Compass, Gauge, Play, Plus, UserRound, Wrench } from "lucide-react";
import { ENGINEERING_DISCIPLINES } from "@/types/engineering";
import { DISCIPLINE_INFO } from "@/lib/engineering/disciplines";
import { buttonClasses } from "@/components/ui/button";
import { SectionLabel } from "@/components/ui/card";

const WORKFLOW_STEPS = [
  {
    number: "01",
    icon: Bot,
    title: "Describe your idea",
    body: "Use Idea Studio to explain what you want to build in plain language. FORGE asks a few targeted questions when something essential is missing, then defines the engineering problem, disciplines, and technical challenges.",
  },
  {
    number: "02",
    icon: Gauge,
    title: "Check what is realistic",
    body: "FORGE maps subsystems, dependencies, and preliminary components, then its deterministic engine checks budget, tools, materials, software, skills, and time. When constraints conflict, FORGE proposes realistic alternatives.",
  },
  {
    number: "03",
    icon: Wrench,
    title: "Build, test, and ask",
    body: "Follow the roadmap in your tabbed project workspace. Compare alternatives, re-check feasibility, mark stage progress, and ask the contextual assistant about your actual project data.",
  },
];

const AI_POINTS = [
  "Defines the engineering problem, disciplines, and challenges.",
  "Proposes subsystems, dependency explanations, components, and build stages.",
  "Suggests realistic alternatives when constraints conflict.",
  "Explains concepts at your experience level without replacing your idea.",
];

const ENGINE_POINTS = [
  "Calculates component totals and separates estimates from confirmed costs.",
  "Compares known costs, tools, materials, software, skills, and time with your limits.",
  "Reports missing or unknown data instead of inventing answers.",
  "Re-runs instantly when you change the plan or select an alternative.",
];

export default function HomePage() {
  return (
    <div className="space-y-12">
      <section className="relative overflow-hidden rounded-md border border-line bg-surface">
        <div className="bg-grid-fade pointer-events-none absolute inset-0" aria-hidden />
        <div className="relative px-6 py-10 sm:px-10 sm:py-14">
          <SectionLabel className="text-accent">FORGE · Engineering project platform</SectionLabel>
          <h1 className="mt-3 max-w-3xl text-3xl font-semibold leading-[1.08] tracking-[-0.03em] text-ink sm:text-[42px]">
            From imagination to engineering.
          </h1>
          <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-ink-muted sm:text-base">
            FORGE helps students turn rough ideas into real engineering projects, whatever your
            budget, equipment, or experience. AI interprets your idea. A separate deterministic
            engine checks whether it is achievable. You build and test.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-2">
            <Link
              href="/projects/new"
              className={buttonClasses({ variant: "primary", size: "lg" })}
            >
              <Plus className="h-4 w-4" aria-hidden />
              Start a new project
            </Link>
            <Link
              href="/account?mode=demo"
              className={buttonClasses({ variant: "secondary", size: "lg" })}
            >
              <Play className="h-4 w-4" aria-hidden />
              Demo account
            </Link>
            <Link
              href="/dashboard"
              className={buttonClasses({ variant: "ghost", size: "lg" })}
            >
              <UserRound className="h-4 w-4" aria-hidden />
              Continue as guest
            </Link>
          </div>

          <div className="mt-8 grid gap-5 border-t border-line pt-5 sm:grid-cols-[auto_1fr] sm:items-start sm:gap-8">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-ink-muted">
              <span className="font-mono text-[11px] text-ink-faint">Account</span>
              <Link
                href="/account?mode=signin"
                className="font-medium text-accent underline-offset-2 hover:underline"
              >
                Sign in
              </Link>
              <span aria-hidden className="text-line-strong">·</span>
              <Link
                href="/account?mode=signup"
                className="font-medium text-accent underline-offset-2 hover:underline"
              >
                Create account
              </Link>
              <span aria-hidden className="text-line-strong">·</span>
              <span>Guest projects stay in this browser only.</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
              <span className="mr-1 font-mono text-[11px] text-ink-faint">Built for</span>
              {ENGINEERING_DISCIPLINES.map((discipline) => (
                <span
                  key={discipline}
                  className="rounded-[4px] border border-line bg-surface-subtle px-2 py-0.5 text-[11px] text-ink-muted"
                >
                  {DISCIPLINE_INFO[discipline].label}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="how-it-works-heading">
        <div className="flex flex-col gap-1">
          <SectionLabel>How it works</SectionLabel>
          <h2
            id="how-it-works-heading"
            className="text-xl font-semibold tracking-[-0.015em] text-ink"
          >
            An engineering workflow, not a chatbot
          </h2>
        </div>
        <div className="mt-4 grid divide-y divide-line overflow-hidden rounded-md border border-line bg-surface md:grid-cols-3 md:divide-x md:divide-y-0">
          {WORKFLOW_STEPS.map(({ number, icon: Icon, title, body }) => (
            <article key={number} className="p-5 sm:p-6">
              <div className="flex items-center justify-between">
                <span className="flex h-8 w-8 items-center justify-center rounded-md border border-line bg-surface-raised text-ink-muted">
                  <Icon className="h-4 w-4" aria-hidden />
                </span>
                <span className="font-mono text-[11px] text-ink-faint">{number}</span>
              </div>
              <h3 className="mt-4 text-[15px] font-semibold tracking-[-0.01em] text-ink">{title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{body}</p>
            </article>
          ))}
        </div>
      </section>

      <section
        className="grid gap-8 border-t border-line pt-8 md:grid-cols-2 md:gap-12"
        aria-label="How AI and the engineering engine work together"
      >
        <div className="border-t-2 border-t-accent/60 pt-4">
          <div className="flex items-center gap-2">
            <Bot className="h-4 w-4 text-accent" aria-hidden />
            <SectionLabel className="text-accent">AI layer</SectionLabel>
          </div>
          <h2 className="mt-2 text-lg font-semibold tracking-[-0.015em] text-ink">
            AI interprets and explains
          </h2>
          <ul className="mt-3 space-y-2">
            {AI_POINTS.map((point) => (
              <li key={point} className="flex gap-2.5 text-sm leading-relaxed text-ink-muted">
                <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-accent/80" aria-hidden />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="border-t border-t-line pt-4 md:border-t-2 md:border-t-info/50">
          <div className="flex items-center gap-2">
            <Gauge className="h-4 w-4 text-info" aria-hidden />
            <SectionLabel className="text-info">Engineering engine</SectionLabel>
          </div>
          <h2 className="mt-2 text-lg font-semibold tracking-[-0.015em] text-ink">
            The engine calculates and checks
          </h2>
          <ul className="mt-3 space-y-2">
            {ENGINE_POINTS.map((point) => (
              <li key={point} className="flex gap-2.5 text-sm leading-relaxed text-ink-muted">
                <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-info/80" aria-hidden />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="flex flex-col items-start justify-between gap-5 border-y border-line py-8 sm:flex-row sm:items-center">
        <div>
          <SectionLabel>Ready when you are</SectionLabel>
          <h2 className="mt-1.5 text-xl font-semibold tracking-[-0.015em] text-ink">
            Have an idea you want to build?
          </h2>
          <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-ink-muted">
            Describe it in plain language. FORGE will help you shape a realistic objective, plan
            the parts and stages, and check your constraints before you spend money.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/projects/new"
            className={buttonClasses({ variant: "primary", size: "lg" })}
          >
            Start a new project
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
          <Link href="/explore" className={buttonClasses({ variant: "secondary", size: "lg" })}>
            <Compass className="h-4 w-4" aria-hidden />
            Explore ideas
          </Link>
        </div>
      </section>
    </div>
  );
}
