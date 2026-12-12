import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import { SiteFooter } from "../components/site-footer";
import { ThemeSync } from "../components/theme-sync";
import { SiteHeader } from "../components/site-header";
import { site } from "../lib/seo";
import "./globals.css";
import "./portal-system.css";
import "./life-themes.css";
import "./auth-experience.css";
import "./interface-polish.css";
import "./review-12-11.css";
import "./mobile-experience.css";
import "./ecosystem-v2.css";
import "./cv-studio.css";
import "./company-intel.css";
import "./career-interview.css";
import "./taste-polish.css";

const plexSans = IBM_Plex_Sans({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-sans-loaded",
});

const plexMono = IBM_Plex_Mono({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500"],
  display: "swap",
  variable: "--font-mono-loaded",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f8fc" },
    { media: "(prefers-color-scheme: dark)", color: "#131827" },
  ],
};

export function generateMetadata(): Metadata {
  const config = site();
  return {
    metadataBase: new URL(config.origin),
    applicationName: "HMB Life",
    title: {
      default: "HMB Life | Cơ hội phù hợp, bước tiến của bạn",
      template: "%s | Life",
    },
    description:
      "Tìm việc làm, xây dựng hồ sơ chuyên nghiệp và kết nối cộng đồng nghề nghiệp cùng HMB Life.",
    keywords: [
      "HMB Life",
      "tìm việc làm",
      "tuyển dụng IT",
      "mạng lưới nghề nghiệp",
      "tạo CV chuyên nghiệp",
      "cộng đồng công nghệ",
    ],
    category: "career",
    formatDetection: { telephone: false },
    robots: config.indexable
      ? { index: true, follow: true }
      : { index: false, follow: false },
    openGraph: {
      type: "website",
      locale: "vi_VN",
      siteName: "HMB Life",
      title: "HMB Life | Cơ hội phù hợp, bước tiến của bạn",
      description:
        "Tìm việc làm, xây dựng hồ sơ chuyên nghiệp và kết nối cộng đồng nghề nghiệp cùng HMB Life.",
      url: config.origin,
      images: [
        {
          url: "/opengraph-image",
          width: 1200,
          height: 630,
          alt: "HMB Life — Mạng lưới nghề nghiệp & Tuyển dụng",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: "HMB Life | Cơ hội phù hợp, bước tiến của bạn",
      description:
        "Tìm việc làm, xây dựng hồ sơ chuyên nghiệp và kết nối cộng đồng nghề nghiệp cùng HMB Life.",
      images: ["/opengraph-image"],
    },
  };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="vi"
      className={`${plexSans.variable} ${plexMono.variable}`}
      data-type="software"
      data-radius="soft"
      suppressHydrationWarning
    >
      <body>
        <a className="skip-link" href="#main">
          Bỏ qua điều hướng
        </a>
        <ThemeSync />
        <SiteHeader />
        <main id="main" className="main-content" tabIndex={-1}>
          {children}
        </main>
        <SiteFooter />
      </body>
    </html>
  );
}
