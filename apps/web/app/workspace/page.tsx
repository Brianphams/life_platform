import "../company-intel.css";
import "../career-interview.css";
import { metadata } from "../../lib/seo";
import { WorkspaceClientLoader } from "../../components/workspace-client-loader";

export const generateMetadata = () =>
  metadata(
    "Không gian Doanh nghiệp & Quản trị HR",
    "Phân quyền role công ty, theo dõi tiến độ HR, chạy quảng cáo tuyển dụng và đào tạo nhân sự sau nhận việc.",
    "/workspace",
    false,
  );

export default function WorkspacePage() {
  return <WorkspaceClientLoader />;
}
