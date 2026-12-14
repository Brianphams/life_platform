import "../career-interview.css";
import { metadata } from "../../lib/seo";
import { AiCoachHub } from "../../components/ai-coach-hub";

export const generateMetadata = () =>
  metadata(
    "Luyện phỏng vấn AI",
    "Ôn nhanh 1 câu tức thì, luyện nói trực tiếp bằng giọng Việt trên trình duyệt và chấm điểm chuyên sâu theo cấp bậc cùng AI.",
    "/ai-coach",
    false,
  );

export default function AiCoachPage() {
  return <AiCoachHub />;
}
