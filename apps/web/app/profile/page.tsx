import { ProfileEditor } from "../../components/profile-editor";
export const metadata = {
  title: "Hồ sơ của bạn",
  robots: { index: false, follow: false },
};
export default function Profile() {
  return <ProfileEditor />;
}
