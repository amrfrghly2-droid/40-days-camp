import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Cairo } from "next/font/google";
import "./style.css";

const cairo = Cairo({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
  variable: "--font-cairo",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#0a0e1a",
};

export const metadata: Metadata = {
  metadataBase: new URL("https://40-days-camp.vercel.app"),
  title: "منصة تيم متابعة دكتور عمر جمال",
  description:
    "منصة متابعة دكتور عمر جمال لطلاب الثانوية العامة والأزهرية، لتنظيم المهام الدراسية وقياس الإنجاز والمتابعة المستمرة.",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "منصة تيم متابعة دكتور عمر جمال",
    description:
      "منصة متابعة دكتور عمر جمال لطلاب الثانوية العامة والأزهرية، لتنظيم المهام الدراسية وقياس الإنجاز والمتابعة المستمرة.",
    url: "https://40-days-camp.vercel.app/",
    siteName: "منصة تيم متابعة دكتور عمر جمال",
    locale: "ar_EG",
    type: "website",
  },
  verification: {
    google: "ASnpOJ2qJCThVjTFZ-_asq0HJwnvNA8w2q-A1YOhfD4",
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="ar" dir="rtl" className={`${cairo.variable} dark`}>
      <body className="bg-[#0a0e1a] text-slate-100 font-sans antialiased selection:bg-indigo-500/30 selection:text-indigo-200 overflow-x-hidden">
        {children}
      </body>
    </html>
  );
}
