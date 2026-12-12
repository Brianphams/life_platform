import { ExternalJobs } from "../../components/external-jobs";
export const metadata = {
  title: "Việc làm tổng hợp",
  description:
    "Khám phá việc làm từ các nguồn tuyển dụng được tổng hợp trên Life.",
  robots: { index: false, follow: false },
};
export default function ExternalJobsPage() {
  return <ExternalJobs />;
}
