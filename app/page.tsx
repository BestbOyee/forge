import Link from "next/link";
import {
  ArrowRight,
  Bot,
  Compass,
  Gauge,
  Play,
  Plus,
  ShieldCheck,
  UserRound,
  Wrench,
} from "lucide-react";
import { ENGINEERING_DISCIPLINES } from "@/types/engineering";
import { DISCIPLINE_INFO } from "@/lib/engineering/disciplines";
import { buttonClasses } from "@/components/ui/button";
import { SectionLabel } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Kbd } from "@/components/ui/kbd";
import { Reveal } from "@/components/motion/reveal";
import { AccentBeam, HeroBackdrop } from "@/components/effects/hero-backdrop";

const PIPELINE = [
  { number: "01", title: "Define", detail: "Problem, users, limits" },
  { number: "02", title: "Design", detail: "Subsystems and interfaces" },
  { number: "03", title: "Validate", detail: "Budget, tools, compatibility" },
  { number: "04", title: "Build", detail: "Stages, parts, measurements" },
  { number: "05", title: "Test", detail: "Runs, experiments, evidence" },
];

const WORKFLOW_STEPS = [
  {
    number: "01",
    icon: Bot,
    title: "Describe your idea",
    body: "Explain what you want to build in plain language. FORGE defines the engineering problem, disciplines, and technical challenges.",
  },
  {
    number: "02",
    icon: Gauge,
    title: "Check what is realistic",
    body: "FORGE maps subsystems and components, then a deterministic engine checks budget, tools, materials, skills, and time against your limits.",
  },
  {
    number: "03",
    icon: Wrench,
    title: "Build, test, and improve",
    body: "Work through the roadmap, compare alternatives, run simulations, record measurements, and validate your project with real evidence.",
  },
];

const AI_POINTS = [
  "Defines the engineering problem, disciplines, and challenges.",
  "Proposes subsystems, interfaces, components, and build stages.",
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
    <div className="space-y-16">
      <section className="relative overflow-hidden rounded-xl border border-line bg-surface shadow-[var(--shadow-panel)]">
        <HeroBackdrop />
        <div className="relative grid lg:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)]">
          <div className="flex flex-col justify-center p-6 sm:p-10 lg:p-12">
            <Badge tone="accent" className="w-fit gap-2 px-2 py-1" dot>
              FORGE · Engineering project platform
            </Badge>
            <h1 className="mt-5 max-w-2xl text-[36px] font-semibold leading-[1.02] tracking-[-0.04em] text-ink sm:text-[50px]">
              From imagination to{" "}
              <span className="bg-gradient-to-r from-accent-strong via-accent to-[#c26a3a] bg-clip-text text-transparent">
                engineering.
              </span>
            </h1>
            <p className="mt-5 max-w-xl text-sm leading-relaxed text-ink-muted sm:text-[15px]">
              Turn a rough idea into a real engineering project, whatever your budget, equipment,
              or experience. AI interprets your idea. A deterministic engine checks what is
              achievable. You build, measure, and test.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-2.5">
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

            <div className="mt-9 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line/80 pt-5 text-xs text-ink-muted">
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                Account
              </span>
              <Link
                href="/account?mode=signin"
                className="font-medium text-accent underline-offset-2 hover:underline"
              >
                Sign in
              </Link>
              <span aria-hidden className="text-line-strong">
                ·
              </span>
              <Link
                href="/account?mode=signup"
                className="font-medium text-accent underline-offset-2 hover:underline"
              >
                Create account
              </Link>
              <span aria-hidden className="text-line-strong">
                ·
              </span>
              <span>Guest projects stay in this browser only.</span>
            </div>
          </div>

          {/* Engineering pipeline schematic: shows the real workflow structure */}
          <div className="relative border-t border-line/80 bg-shell/70 p-5 backdrop-blur-sm sm:p-7 lg:border-l lg:border-t-0">
            <div className="bg-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden />
            <AccentBeam className="pointer-events-none absolute inset-x-10 top-0 h-px overflow-hidden" />
            <div className="relative">
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-ink-faint">
                  Workflow schematic
                </p>
                <span className="font-mono text-[10px] text-ink-faint">FIG. 01</span>
              </div>

              <ol className="relative mt-5 space-y-2">
                <span
                  aria-hidden
                  className="absolute bottom-5 left-[22px] top-5 w-px bg-line"
                />
                {PIPELINE.map((stage, index) => (
                  <li
                    key={stage.number}
                    className={
                      index === 2
                        ? "relative flex items-center gap-3 rounded-lg border border-accent/35 bg-surface/95 px-3 py-2.5 shadow-[0_10px_30px_-22px_rgb(232_121_50/0.9)]"
                        : "relative flex items-center gap-3 rounded-lg border border-line bg-surface/85 px-3 py-2.5 transition-colors hover:border-line-strong"
                    }
                  >
                    <span
                      className={
                        index === 2
                          ? "flex h-6 w-6 shrink-0 items-center justify-center rounded-[5px] border border-accent/45 bg-accent/10 font-mono text-[10px] text-accent"
                          : "flex h-6 w-6 shrink-0 items-center justify-center rounded-[5px] border border-line bg-surface-raised font-mono text-[10px] text-ink-faint"
                      }
                    >
                      {stage.number}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-medium text-ink">{stage.title}</span>
                      <span className="block truncate text-[11px] text-ink-faint">
                        {stage.detail}
                      </span>
                    </span>
                    <span
                      aria-hidden
                      className={
                        index < 2
                          ? "h-1.5 w-1.5 rounded-full bg-ok"
                          : index === 2
                            ? "animate-pulse-dot h-1.5 w-1.5 rounded-full bg-accent"
                            : "h-1.5 w-1.5 rounded-full bg-line-strong"
                      }
                    />
                  </li>
                ))}
              </ol>

              <div className="mt-4 grid grid-cols-3 divide-x divide-line rounded-lg border border-line bg-surface/90">
                {[
                  ["Input", "Your idea"],
                  ["Engine", "Deterministic"],
                  ["Output", "Build plan"],
                ].map(([label, value]) => (
                  <div key={label} className="px-2.5 py-2.5">
                    <p className="font-mono text-[9px] uppercase tracking-[0.12em] text-ink-faint">
                      {label}
                    </p>
                    <p className="mt-1 truncate font-mono text-[11px] text-ink-muted">{value}</p>
                  </div>
                ))}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-1.5">
                <span className="mr-1 font-mono text-[10px] text-ink-faint">Built for</span>
                {ENGINEERING_DISCIPLINES.map((discipline) => (
                  <span
                    key={discipline}
                    className="rounded-[4px] border border-line bg-surface px-1.5 py-0.5 text-[10px] text-ink-muted"
                  >
                    {DISCIPLINE_INFO[discipline].label}
                  </span>
                ))}
              </div>

              <div className="mt-5 flex items-center gap-2 border-t border-line/80 pt-3 text-[11px] text-ink-faint">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-ok" aria-hidden />
                <span>Deterministic checks decide. AI explains.</span>
                <span className="ml-auto hidden items-center gap-1 sm:flex">
                  <Kbd>⌘</Kbd>
                  <Kbd>K</Kbd>
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="how-it-works-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <SectionLabel>How it works</SectionLabel>
            <h2
              id="how-it-works-heading"
              className="mt-1.5 text-xl font-semibold tracking-[-0.025em] text-ink sm:text-2xl"
            >
              An engineering workflow, not a chatbot
            </h2>
          </div>
          <Link
            href="/explore"
            className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:text-accent-strong"
          >
            Explore starter ideas
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </div>
        <div className="mt-5 grid divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface shadow-[var(--shadow-panel)] md:grid-cols-3 md:divide-x md:divide-y-0">
          {WORKFLOW_STEPS.map(({ number, icon: Icon, title, body }, index) => (
            <Reveal key={number} delay={index * 0.05}>
              <article className="group relative h-full p-5 transition-colors hover:bg-surface-raised/30 sm:p-6">
                <div className="flex items-center justify-between">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface-raised text-ink-muted transition-colors group-hover:border-accent/35 group-hover:text-accent">
                    <Icon className="h-4 w-4" aria-hidden />
                  </span>
                  <span className="font-mono text-[11px] text-ink-faint">{number}</span>
                </div>
                <h3 className="mt-4 text-sm font-semibold tracking-[-0.01em] text-ink">{title}</h3>
                <p className="mt-2 text-[13px] leading-relaxed text-ink-muted">{body}</p>
              </article>
            </Reveal>
          ))}
        </div>
      </section>

      <section
        className="grid gap-8 border-t border-line pt-10 md:grid-cols-2 md:gap-12"
        aria-label="How AI and the engineering engine work together"
      >
        <Reveal className="space-y-4">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-md border border-accent/25 bg-accent/10">
              <Bot className="h-3.5 w-3.5 text-accent" aria-hidden />
            </span>
            <SectionLabel className="text-accent">AI layer</SectionLabel>
          </div>
          <div>
            <h2 className="text-lg font-semibold tracking-[-0.02em] text-ink">
              AI interprets and explains
            </h2>
            <ul className="mt-3 space-y-2.5 border-t border-line pt-3.5">
              {AI_POINTS.map((point) => (
                <li key={point} className="flex gap-2.5 text-[13px] leading-relaxed text-ink-muted">
                  <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-accent/80" aria-hidden />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>
        </Reveal>

        <Reveal className="space-y-4" delay={0.08}>
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-md border border-info/25 bg-info-soft">
              <Gauge className="h-3.5 w-3.5 text-info" aria-hidden />
            </span>
            <SectionLabel className="text-info">Engineering engine</SectionLabel>
          </div>
          <div>
            <h2 className="text-lg font-semibold tracking-[-0.02em] text-ink">
              The engine calculates and checks
            </h2>
            <ul className="mt-3 space-y-2.5 border-t border-line pt-3.5">
              {ENGINE_POINTS.map((point) => (
                <li key={point} className="flex gap-2.5 text-[13px] leading-relaxed text-ink-muted">
                  <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-info/80" aria-hidden />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>
        </Reveal>
      </section>

      <Reveal>
        <section className="relative overflow-hidden rounded-xl border border-line bg-surface bg-forge-panel">
          <span aria-hidden className="absolute inset-y-0 left-0 w-[2px] bg-accent" />
          <div
            aria-hidden
            className="pointer-events-none absolute -right-24 -top-32 h-72 w-72 rounded-full opacity-60 blur-3xl"
            style={{
              background:
                "radial-gradient(closest-side, rgb(232 121 50 / 0.14), transparent 70%)",
            }}
          />
          <div className="relative flex flex-col gap-5 p-5 pl-6 sm:flex-row sm:items-center sm:justify-between sm:p-8 sm:pl-9">
            <div>
              <SectionLabel>Ready when you are</SectionLabel>
              <h2 className="mt-1.5 text-xl font-semibold tracking-[-0.025em] text-ink sm:text-2xl">
                Have an idea you want to build?
              </h2>
              <p className="mt-2 max-w-xl text-[13px] leading-relaxed text-ink-muted">
                Describe it in plain language. FORGE will shape a realistic objective, plan the
                parts and stages, and check your constraints before you spend money.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <Link
                href="/projects/new"
                className={buttonClasses({ variant: "primary", size: "lg" })}
              >
                Start a new project
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <Link
                href="/explore"
                className={buttonClasses({ variant: "secondary", size: "lg" })}
              >
                <Compass className="h-4 w-4" aria-hidden />
                Explore ideas
              </Link>
            </div>
          </div>
        </section>
      </Reveal>
    </div>
  );
}
