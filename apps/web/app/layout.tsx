import type { Metadata, Viewport } from "next";
import "@fontsource/be-vietnam-pro/latin-400.css";
import "@fontsource/be-vietnam-pro/latin-500.css";
import "@fontsource/be-vietnam-pro/latin-600.css";
import "@fontsource/be-vietnam-pro/latin-700.css";
import "@fontsource/be-vietnam-pro/vietnamese-400.css";
import "@fontsource/be-vietnam-pro/vietnamese-500.css";
import "@fontsource/be-vietnam-pro/vietnamese-600.css";
import "@fontsource/be-vietnam-pro/vietnamese-700.css";
import { SiteFooter } from "../components/site-footer";
import { ThemeSync } from "../components/theme-sync";
import { SiteHeader } from "../components/site-header";
import { site } from "../lib/seo";
import "./globals.css";
import "./portal-system.css";
import "./life-themes.css";
import "./interface-polish.css";
import "./review-12-11.css";
import "./ecosystem-v2.css";
import "./taste-polish.css";
import "./stitch-design-system.css";
import "./mobile-experience.css";
import "./adaptive-performance.css";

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
      data-type="software"
      data-radius="soft"
      data-perf-tier="balanced"
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var p=localStorage.getItem("life:perf-pref")||"auto";var t=p;if(p==="auto"){var rm=matchMedia("(prefers-reduced-motion: reduce)").matches;var c=navigator.connection||{};var sd=c.saveData||c.effectiveType==="2g"||c.effectiveType==="slow-2g";var hc=navigator.hardwareConcurrency||4;var dm=navigator.deviceMemory||0;var coarse=matchMedia("(pointer: coarse)").matches;if(rm||sd||hc<=3||(dm>0&&dm<=3))t="lite";else if(!coarse&&hc>=8&&(dm===0||dm>=8)&&innerWidth>=1024)t="high";else t="balanced";}document.documentElement.dataset.perfTier=t;document.documentElement.dataset.perfPref=p;}catch(e){}})();`,
          }}
        />
      </head>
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
