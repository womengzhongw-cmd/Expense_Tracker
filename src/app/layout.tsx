import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Personal Ledger",
  description: "A personal cross-device bookkeeping app.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
