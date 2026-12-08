import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "40 DAYS CAMP",
    short_name: "40 DAYS CAMP",
    description: "منصة معسكر الأربعين يومًا للمذاكرة والمتابعة",
    start_url: "/",
    display: "standalone",
    background_color: "#f7f5ef",
    theme_color: "#101b36",
    dir: "rtl",
    lang: "ar",
    icons: [{ src: "/favicon.svg", sizes: "any", type: "image/svg+xml" }]
  };
}
