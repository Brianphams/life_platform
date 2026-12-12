import { metadata } from "../../lib/seo";
import { ExploreHub } from "../../components/explore-hub";

export const generateMetadata = () =>
  metadata(
    "Khám phá hệ sinh thái",
    "Khám phá chủ đề thịnh hành, doanh nghiệp có AI hỏi đáp, cơ hội việc làm và lộ trình kỹ năng trên HMB Life.",
    "/explore",
    false,
  );

export default function ExplorePage() {
  return <ExploreHub />;
}
