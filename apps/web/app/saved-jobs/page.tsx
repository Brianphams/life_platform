import { SavedJobs } from "../../components/saved-jobs";
export const metadata = {
  title: "Việc làm đã lưu",
  description:
    "Quản lý danh sách cơ hội việc làm đã lưu và thông báo việc làm phù hợp trên HMB Life.",
  robots: { index: false, follow: false },
};
export default function SavedJobsPage() {
  return <SavedJobs />;
}
