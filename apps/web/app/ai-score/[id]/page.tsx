import { ApplicationDetail } from "../../../components/application-detail";
export const metadata = {
  title: "Phân tích ứng viên",
  robots: { index: false, follow: false },
};
export default async function AiScorePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ApplicationDetail id={id} />;
}
