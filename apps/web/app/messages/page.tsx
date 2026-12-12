import { Messaging } from "../../components/messaging";
export const metadata = {
  title: "Tin nhắn",
  description:
    "Trao đổi trực tiếp với nhà tuyển dụng và chuyên gia trong mạng lưới HMB Life.",
  robots: { index: false, follow: false },
};
export default function MessagesPage() {
  return <Messaging />;
}
