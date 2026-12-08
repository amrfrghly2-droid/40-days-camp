import type { Metadata } from "next";
import React from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "منصة تيم متابعة دكتور عمر جمال",
  description: "منصة متابعة الساعات المعتمدة وتحدي 100 ساعة والشارات وسجل التدقيق",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ar" dir="rtl">
      <body className="min-h-screen bg-[#07090F] text-[#F8FAFC] antialiased">
        {children}
      </body>
    </html>
  );
}
