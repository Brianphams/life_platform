import { Feed } from "../../components/feed";
export const metadata = {
  title: "Bảng tin nghề nghiệp",
  description:
    "Chia sẻ kinh nghiệm và kết nối với cộng đồng nghề nghiệp trên Life.",
  robots: { index: false, follow: false },
};
export default function FeedPage() {
  return <Feed />;
}
