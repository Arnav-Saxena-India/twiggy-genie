import type { Metadata } from "next";
import { Khand, Mukta } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

// both fonts also cover Hindi
const khand = Khand({ subsets: ["latin", "devanagari"], weight: "600", variable: "--font-sign" });
const mukta = Mukta({ subsets: ["latin", "devanagari"], weight: ["400", "600"], variable: "--font-body" });

export const metadata: Metadata = {
  title: "Twiggy Genie",
  description: "Order food by chatting, with your diet and allergies checked on every dish",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${khand.variable} ${mukta.variable}`}>
      <body>{children}</body>
    </html>
  );
}
