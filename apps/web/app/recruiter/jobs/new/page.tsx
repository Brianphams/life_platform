import { JobCreate } from "../../../../components/job-create";
export const metadata = {
  title: "Đăng tin tuyển dụng",
  robots: { index: false, follow: false },
};
export default function NewJobPage() {
  return <JobCreate />;
}
