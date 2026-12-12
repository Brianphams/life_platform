import { AdminModeration } from "../../../components/admin-moderation";
export const metadata = {
  title: "Quản trị nội dung",
  robots: { index: false, follow: false },
};
export default function ModerationPage() {
  return <AdminModeration />;
}
