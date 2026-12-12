import { NotificationList } from "../../components/notification-list";
export const metadata = {
  title: "Thông báo",
  description:
    "Cập nhật trạng thái ứng tuyển, lời mời kết nối mới và hoạt động cộng đồng trên HMB Life.",
  robots: { index: false, follow: false },
};
export default function NotificationsPage() {
  return <NotificationList />;
}
