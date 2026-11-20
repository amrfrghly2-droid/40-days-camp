
import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./style.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://dr-omar-team2027.vercel.app"),

  title: "منصة الدكتور عمر جمال",

  description:
    "منصة متابعة الدكتور عمر جمال لمتابعة طلاب الثانوية العامة والأزهرية، وتنظيم المهام الدراسية، وقياس الإنجاز، والتواصل والمتابعة المستمرة.",

  alternates: {
    canonical: "/",
  },

  openGraph: {
    title: "منصة دكتور عمر جمال",
    description:
      "منصة متابعة دكتور عمر جمال لمتابعة طلاب الثانوية العامة والأزهرية، وتنظيم المهام الدراسية، وقياس الإنجاز، والتواصل والمتابعة المستمرة.",
    url: "https://dr-omar-team2027.vercel.app/",
    siteName: "منصة دكتور عمر جمال",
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
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
