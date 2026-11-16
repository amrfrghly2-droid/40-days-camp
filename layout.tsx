import type { Metadata } from "next";
import "./style.css";

export const metadata: Metadata = {
  title: "40 DAYS CAMP",
  description: "رحلة 40 يوم من الالتزام والإنجاز",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
