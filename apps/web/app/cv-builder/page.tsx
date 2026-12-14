import "../cv-studio.css";
import { metadata as seoMetadata } from "../../lib/seo";
import { CvStudioLoader } from "../../components/cv-studio-loader";

export const generateMetadata = () =>
  seoMetadata(
    "Tạo CV",
    "Tạo và tùy chỉnh CV chuyên nghiệp, đồng bộ từ hồ sơ cá nhân và xuất PDF chuẩn tuyển dụng.",
    "/cv-builder",
    false,
  );

export default function CvBuilderPage() {
  return <CvStudioLoader />;
}
