import { ApplicationDetail } from "../../../components/application-detail";
export const metadata = {
  title: "Chi tiết hồ sơ · Life",
  robots: { index: false },
};
export default async function ApplicationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ApplicationDetail id={id} />;
}
