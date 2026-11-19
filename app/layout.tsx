import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./style.css";

export const metadata: Metadata = {
  title: "منصة دكتور عمر جمال | منصة مذاكرة ومتابعة",
  description: "منصة مذاكرة ومتابعة خاصة بدكتور عمر جمال لمتابعة طلاب الثانوية العامة والأزهرية.",
  verification: {
    google: "ASnpOJ2qJCThVjTFZ-_asq0HJwnvNA8w2q-A1YOhfD4",
  },
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <html lang="ar" dir="rtl"><body>{children}</body></html>;
}
