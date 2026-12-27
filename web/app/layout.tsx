import type { Metadata } from "next";
import { Khand, Mukta } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

// both fonts also cover Hindi
const khand = Khand({ subsets: ["latin", "devanagari"], weight: "600", variable: "--font-sign" });
const mukta = Mukta({ subsets: ["latin", "devanagari"], weight: ["400", "500", "600"], variable: "--font-body" });

export const metadata: Metadata = {
  title: "Twiggy Genie",
  description: "Order food by chatting, with your diet and allergies checked on every dish",
};

// runs before the page shows, so a saved theme doesn't flash
const applyTheme = `try{const t=localStorage.getItem("theme");if(t)document.documentElement.dataset.theme=t}catch{}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${khand.variable} ${mukta.variable}`} suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: applyTheme }} />
        {children}
      </body>
    </html>
  );
}
