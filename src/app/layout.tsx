import type { Metadata, Viewport } from "next";
import { Source_Serif_4 } from "next/font/google";
import { SkipToMenu } from "./skip-to-menu";
import "./globals.css";

// Apple devices use New York (ui-serif) and never download this.
const serif = Source_Serif_4({ subsets: ["latin"], variable: "--font-serif-fallback", display: "swap", preload: false });

export const metadata: Metadata = {
  title: "Fitness Tracker",
  description: "Log food fast. Hit your targets.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f6f3" },
    { media: "(prefers-color-scheme: dark)", color: "#1b1c1e" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${serif.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col"><SkipToMenu />{children}</body>
    </html>
  );
}
