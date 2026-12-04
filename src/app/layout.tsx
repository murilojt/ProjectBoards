import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "Quadros", description: "Gestão de cards em boards" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
