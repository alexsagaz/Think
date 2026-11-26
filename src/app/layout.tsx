import type { Metadata, Viewport } from "next";
import { Newsreader, Work_Sans } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

const serif = Newsreader({ subsets: ["latin"], variable: "--font-serif-app", display: "swap" });
const sans = Work_Sans({ subsets: ["latin"], variable: "--font-sans-app", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Rotina", template: "%s · Rotina" },
  description: "Rotina semanal adaptativa e tarefas.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f5efe4",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" className={`${serif.variable} ${sans.variable}`}>
      <body className="min-h-dvh font-sans">
        {children}
        <Toaster position="bottom-center" richColors closeButton />
      </body>
    </html>
  );
}
