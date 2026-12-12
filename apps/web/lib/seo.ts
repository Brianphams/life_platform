import type { Metadata } from "next";
import { siteConfig } from "@talentflow/contracts";

export const site = () => siteConfig(process.env);

const DEFAULT_DESCRIPTION =
  "Kết nối nghề nghiệp, xây dựng hồ sơ chuyên nghiệp và khám phá cơ hội việc làm phù hợp trên HMB Life.";

export function metadata(
  title: string,
  description: string,
  path: string,
  eligible = true,
): Metadata {
  const config = site();
  const url = new URL(path, config.origin).href;
  const ogImage = new URL("/opengraph-image", config.origin).href;
  const cleanDescription = description.trim() || DEFAULT_DESCRIPTION;
  const allowIndex = config.indexable && eligible;

  return {
    title,
    description: cleanDescription,
    alternates: {
      canonical: url,
      languages: { "vi-VN": url },
    },
    robots: config.indexable
      ? {
          index: allowIndex,
          follow: true,
          googleBot: {
            index: allowIndex,
            follow: true,
            "max-image-preview": "large",
            "max-snippet": -1,
            "max-video-preview": -1,
          },
        }
      : { index: false, follow: false },
    openGraph: {
      type: "website",
      locale: "vi_VN",
      siteName: "HMB Life",
      title,
      description: cleanDescription,
      url,
      images: [
        {
          url: ogImage,
          width: 1200,
          height: 630,
          alt: `${title} | HMB Life`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: cleanDescription,
      images: [ogImage],
    },
  };
}
