import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { dictionaries, DEFAULT_LOCALE } from "@/lib/i18n";
import "./globals.css";

const meta = dictionaries[DEFAULT_LOCALE].meta;

export const metadata: Metadata = {
  title: meta.title,
  description: meta.description,
  applicationName: "ObraFlow",
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  colorScheme: "light",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
