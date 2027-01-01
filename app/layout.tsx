import type { Metadata } from "next";
import { Geist } from "next/font/google";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Koya Talent Proposals",
  description: "Turn sales call notes into approved client proposals.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The theme class is set in the browser before React takes over.
    <html
      lang="en"
      className={`${geistSans.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full text-sm">
        <ThemeProvider>
          {/* Its own stacking context, so overlays always sit above it. */}
          <div className="isolate">{children}</div>
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
