import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./style.css";

export const metadata: Metadata = {
  title: "40 DAYS CAMP | معسكر الأربعين يومًا",
  description: "منصة متابعة ومذاكرة وتحدي لمدة 40 يومًا"
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <html lang="ar" dir="rtl"><body>{children}</body></html>;
}
