# Hướng dẫn Triển khai HMB Life lên Hostinger (ZIP + MySQL phpMyAdmin)

Tài liệu này hướng dẫn từng bước đẩy trọn bộ **HMB Life** lên **Hostinger Node.js Web App (Business / Cloud)** hoặc **Hostinger VPS** kết hợp cơ sở dữ liệu **MySQL quản lý bằng phpMyAdmin**.

---

## Bước 1 — Tạo Database MySQL & Import 1 Bước qua phpMyAdmin

1. Đăng nhập **Hostinger hPanel** → **Databases** → **Management**.
2. Tạo một cơ sở dữ liệu MySQL mới và ghi lại 4 thông số:
   - `DB_HOST` (thường là `127.0.0.1` hoặc `localhost`)
   - `DB_NAME` (ví dụ `u123456789_hmblife`)
   - `DB_USER` (ví dụ `u123456789_hmblife`)
   - `DB_PASSWORD`
3. Nhấn **Enter phpMyAdmin** → chọn đúng tên database vừa tạo ở cột bên trái → chọn tab **Import**.
4. Kéo thả **1 file duy nhất** trong thư mục `database/hostinger/` (hỗ trợ cả `.sql` và `.sql.gz`):
   - **Bản Production sạch** (đủ 85 bảng + 20 khóa học Edu + 120 câu hỏi phỏng vấn + 6 gói cước + Thư viện Logo + Super Admin): chọn **`00_life_all_in_one.sql.gz`** (hoặc `00_life_all_in_one.sql`).
   - **Bản đầy đủ dữ liệu mẫu trưng bày** (kèm 10 người dùng, 7 doanh nghiệp, 22 việc làm, bài viết, quảng cáo ROI): chọn **`00_life_all_in_one_with_demo.sql.gz`** (hoặc `00_life_all_in_one_with_demo.sql`).
5. Nhấn **Import / Go** → hoàn tất toàn bộ lược đồ và dữ liệu chuẩn `utf8mb4_unicode_ci`.

---

## Bước 2 — Tải File ZIP lên Hostinger Node.js Web App

1. Trên máy local, chạy một trong hai lệnh:
   - `npm run db:export-sql` (sinh mới file SQL + tài khoản Admin đầu tiên tại `dist-hostinger/ADMIN_FIRST_LOGIN_DO_NOT_UPLOAD.txt`)
   - `npm run pack:hostinger` → tạo `dist-hostinger/hmb-life-hostinger.zip` (gọn nhẹ ~2–3 MB, Hostinger tự chạy `npm install` và `npm run build`).
   - Hoặc `npm run pack:hostinger:prebuilt` → tạo `dist-hostinger/hmb-life-hostinger-prebuilt.zip` (đã biên dịch sẵn `dist/` và `.next/`, phù hợp gói Hosting RAM thấp).
2. Trong **Hostinger hPanel** → **Websites** → **Add Website** → chọn **Node.js Web App** → **Upload your project files (.zip)**.
3. Tải file `.zip` lên (`package.json` và `server.mjs` đã nằm sẵn đúng tại gốc file ZIP).
4. Cấu hình lệnh chạy trên hPanel:
   - **Node version:** `20.x` hoặc `22.x`
   - **Build command:** `npm run build` *(nếu dùng bản `--prebuilt`, có thể bỏ trống hoặc đặt `echo Prebuilt`)*
   - **Start command:** `npm run start` *(chạy `node server.mjs` lắng nghe động `process.env.PORT`)*

---

## Bước 3 — Cấu hình Biến Môi trường (Environment Variables trên hPanel)

Tham khảo tệp `.env.hostinger.example` và điền trực tiếp vào mục **Environment Variables** trong hPanel (**tuyệt đối không đưa `.env` thật vào file ZIP**):

- `NODE_ENV=production`
- `HOSTINGER_MANAGED=1`
- `APP_URL=https://tenmiencuaban.vn`
- `SITE_URL=https://tenmiencuaban.vn`
- `AUTH_SECRET=<chuỗi hex ngẫu nhiên tối thiểu 64 ký tự>`
- `DB_HOST=127.0.0.1`
- `DB_PORT=3306`
- `DB_USER=<user MySQL Hostinger>`
- `DB_PASSWORD=<mật khẩu MySQL Hostinger>`
- `DB_NAME=<tên DB MySQL Hostinger>`
- `DB_CONNECTION_LIMIT=8`
- `FILE_STORAGE=database`

---

## Bước 4 — Quản trị Web & Bảo mật Sau Triển khai

1. Mở trình duyệt truy cập `https://tenmiencuaban.vn/health/ready` → trả về `{"status":"ready"}` là kết nối MySQL thành công.
2. Đăng nhập `/auth/sign-in` bằng thông tin tạm thời trong tệp local `dist-hostinger/ADMIN_FIRST_LOGIN_DO_NOT_UPLOAD.txt` và **đổi mật khẩu ngay lập tức**.
3. Vào **`/admin` → Hệ thống → Thương hiệu & Hệ thống** để:
   - Kiểm tra tình trạng MySQL, RAM, HTTPS, dung lượng Thư viện Logo.
   - Cập nhật thông tin ngân hàng **VietQR** và logo thương hiệu.
   - Thêm/ẩn logo trong **Thư viện Logo** trực tiếp không cần sửa code.
4. Vào **`/admin` → Dữ liệu & AI** để nhập Google Gemini / OpenAI API Key (tự động mã hóa **AES-256-GCM** và lưu bền vững vào MySQL).
