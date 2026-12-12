import { notFound } from "next/navigation";
import { SettingsPage } from "../../../components/settings-page";
const sections = [
  "account",
  "profile",
  "privacy",
  "appearance",
  "notifications",
  "security",
];
export const metadata = { robots: { index: false, follow: false } };
export default async function SettingsSection({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (!sections.includes(section)) notFound();
  return <SettingsPage section={section} />;
}
