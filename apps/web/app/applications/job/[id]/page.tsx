import { RecruiterApplicants } from "../../../../components/recruiter-applicants";

export const metadata = { title: "Ứng viên · Life" };

export default async function ApplicantsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <RecruiterApplicants jobId={id} />;
}
