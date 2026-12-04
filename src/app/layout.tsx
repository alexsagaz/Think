import type { Metadata, Viewport } from "next";
import { Figtree } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

// Figtree nos títulos e no texto (decisão 71). "serif" ficou como nome da variável de título.
const display = Figtree({ subsets: ["latin"], variable: "--font-serif-app", display: "swap", weight: ["600", "700", "800"] });
const sans = Figtree({ subsets: ["latin"], variable: "--font-sans-app", display: "swap" });

export const metadata: Metadata = {
  title: { default: "meu OS", template: "%s · meu OS" },
  description: "Organização pessoal e criativa: dia, tarefas, projetos e foco.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#FFF4DE",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" className={`${display.variable} ${sans.variable}`}>
      <body className="min-h-dvh font-sans">
        {children}
        <Toaster position="top-center" closeButton />
      </body>
    </html>
  );
}
