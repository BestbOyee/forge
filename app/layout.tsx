import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { SiteHeader, SiteHeaderFallback } from "@/components/layout/site-header";
import { AuthProvider } from "@/components/auth/auth-provider";
import { DemoBanner } from "@/components/auth/demo-banner";
import { MigrationGate } from "@/components/auth/migration-gate";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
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
  themeColor: "#0b0c0e",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="flex min-h-screen flex-col bg-canvas font-sans text-ink antialiased">
        <a
          href="#main-content"
          className="sr-only z-50 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-accent-ink focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
        >
          Skip to content
        </a>
        <AuthProvider>
          <Suspense fallback={<SiteHeaderFallback />}>
            <SiteHeader />
          </Suspense>
          <DemoBanner />
          <main
            id="main-content"
            tabIndex={-1}
            className="mx-auto w-full max-w-[1240px] flex-1 px-4 pb-16 pt-6 focus:outline-none sm:px-6 lg:px-8"
          >
            {children}
          </main>
          <footer className="border-t border-line">
            <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-2 px-4 py-6 text-xs leading-relaxed text-ink-faint sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
              <p>FORGE — From imagination to engineering.</p>
              <p className="max-w-xl sm:text-right">
                Educational planning tool. AI output is preliminary and must be verified. Guest
                projects stay in this browser only. Registered projects are saved to your account.
              </p>
            </div>
          </footer>
          <MigrationGate />
        </AuthProvider>
      </body>
    </html>
  );
}
