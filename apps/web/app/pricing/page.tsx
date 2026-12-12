import { metadata } from "../../lib/seo";
import { PricingHub } from "../../components/pricing-hub";

export const generateMetadata = () =>
  metadata(
    "Gói dịch vụ & Nâng cấp AI",
    "Bảng giá gói trả phí Cá nhân (Pro Career, Elite AI+) và Tổ chức (Growth, Enterprise) cho dịch vụ AI, Giọng nói Gemini, Edu NotebookLM và Tuyển dụng.",
    "/pricing",
    true,
  );

export default function PricingPage() {
  return <PricingHub />;
}
