import "../career-interview.css";
import { metadata } from "../../lib/seo";
import { CareerGrowthHub } from "../../components/career-growth-hub";

export const generateMetadata = () =>
  metadata(
    "Phỏng vấn & Kỹ năng",
    "Ngân hàng câu hỏi phỏng vấn theo ngành nghề, luyện đề kỹ năng thực chiến và lộ trình hội nhập sau nhận việc.",
    "/career-growth",
    false,
  );

export default function CareerGrowthPage() {
  return <CareerGrowthHub />;
}
