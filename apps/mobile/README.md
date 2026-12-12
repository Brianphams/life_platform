# HMB Life Mobile App (Expo / React Native)

Ứng dụng di động gốc (iOS & Android) cho hệ sinh thái **HMB Life**, được tách gọn theo chiến lược chống phình to:
- Chia sẻ hợp đồng dữ liệu và chuẩn hóa `@handle` từ `@talentflow/contracts`.
- Sử dụng xác thực `Authorization: Bearer` lưu an toàn trong Keychain/Keystore (`expo-secure-store`) kèm tự động xoay vòng `Refresh Token`.
- Hỗ trợ đăng ký Push Notification qua `POST /api/v1/auth/devices`.
- Tập trung 100% vào trải nghiệm cá nhân nhanh mượt (`Bảng tin`, `Khám phá`, `Việc làm`, `Mạng lưới thông minh PYMK`, `Hồ sơ @tagname`). Các tác vụ quản trị HR/ATS bảng biểu nặng được tách sang `/workspace` trên Web.

## Chạy môi trường phát triển
```bash
cd apps/mobile
npm install
EXPO_PUBLIC_API_URL=https://<your-cloudflare-tunnel>.trycloudflare.com npx expo start
```
