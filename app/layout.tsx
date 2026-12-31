import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { SiteHeader, SiteHeaderFallback } from "@/components/layout/site-header";
import { AuthProvider } from "@/components/auth/auth-provider";
import { DemoBanner } from "@/components/auth/demo-banner";
import { MigrationGate } from "@/components/auth/migration-gate";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";

const geistSans = Geist({
  subsets: ["latin"],
  variable: "--font-geist-sans",
  display: "swap",
});

const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
  display: "swap",
});

const SITE_DESCRIPTION =
  "FORGE is an engineering-first project platform that helps students turn ambitious ideas into real, achievable engineering projects.";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  applicationName: "FORGE",
  title: {
    default: "FORGE — From imagination to engineering",
    template: "%s · FORGE",
  },
  description: SITE_DESCRIPTION,
  openGraph: {
    type: "website",
    siteName: "FORGE",
    title: "FORGE — From imagination to engineering",
    description: SITE_DESCRIPTION,
    url: "/",
  },
  twitter: {
    card: "summary",
    title: "FORGE — From imagination to engineering",
    description: SITE_DESCRIPTION,
  },
};

export const viewport: Viewport = {
  colorScheme: "dark",
  themeColor: "#101113",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`${geistSans.variable} ${geistMono.variable}`}
    >
      <body className="flex min-h-screen flex-col bg-canvas font-sans text-ink antialiased">
        <a
          href="#main-content"
          className="sr-only z-[60] rounded-md bg-accent px-4 py-2 text-sm font-semibold text-accent-ink focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
        >
          Skip to content
        </a>
        <AuthProvider>
          <TooltipProvider>
            <Suspense fallback={<SiteHeaderFallback />}>
              <SiteHeader />
            </Suspense>
            <div className="shell-content flex min-h-screen flex-1 flex-col">
              <DemoBanner />
              <main
                id="main-content"
                tabIndex={-1}
                className="mx-auto w-full max-w-[1360px] flex-1 px-4 pb-20 pt-6 focus:outline-none sm:px-6 lg:px-8 lg:pt-7"
              >
                {children}
              </main>
              <footer className="border-t border-line/80 bg-shell/40">
                <div className="mx-auto flex w-full max-w-[1360px] flex-col gap-2 px-4 py-7 text-[11px] leading-relaxed text-ink-faint sm:flex-row sm:items-end sm:justify-between sm:px-6 lg:px-8">
                  <div>
                    <p className="font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-ink-muted">
                      FORGE
                    </p>
                    <p className="mt-1">From imagination to engineering.</p>
                  </div>
                  <p className="max-w-xl sm:text-right">
                    Educational planning tool. AI output is preliminary and must be verified. Guest
                    projects stay in this browser only. Registered projects are saved to your account.
                  </p>
                </div>
              </footer>
            </div>
            <MigrationGate />
            <Toaster />
          </TooltipProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
