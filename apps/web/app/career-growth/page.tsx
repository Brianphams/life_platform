import "../career-interview.css";
import { metadata } from "../../lib/seo";
import { CareerGrowthHub } from "../../components/career-growth-hub";

export const generateMetadata = () =>
  metadata(
    "Phát triển sự nghiệp & Đào tạo",
    "Lộ trình học bù kỹ năng Career Edu, cấp huy hiệu kỹ năng xác thực và hội nhập 30-60-90 ngày sau nhận việc.",
    "/career-growth",
    false,
  );

export default function CareerGrowthPage() {
  return <CareerGrowthHub />;
}
