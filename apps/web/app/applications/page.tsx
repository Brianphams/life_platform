import { ApplicationList } from "../../components/application-list";
export const metadata = {
  title: "Hồ sơ ứng tuyển",
  robots: { index: false, follow: false },
};
export default function ApplicationsPage() {
  return <ApplicationList />;
}
