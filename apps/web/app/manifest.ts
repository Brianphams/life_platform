import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "HMB Life — Mạng lưới nghề nghiệp & Tuyển dụng",
    short_name: "HMB Life",
    description:
      "Tìm việc làm, xây dựng hồ sơ chuyên nghiệp và kết nối cộng đồng nghề nghiệp cùng HMB Life.",
    start_url: "/feed",
    display: "standalone",
    background_color: "#f7f8fc",
    theme_color: "#166b4a",
    lang: "vi",
    icons: [
      {
        src: "/icon",
        sizes: "64x64",
        type: "image/png",
      },
    ],
  };
}
