# Database local thật

Bản chạy thử dùng MariaDB ở `127.0.0.1:33306`, database `talentflow`, API ở cổng 3102 và Next.js ở cổng 3200. Dữ liệu nằm trong `.local/mysql`, tồn tại sau khi tắt và mở lại ứng dụng. Đây là database local, chưa phải triển khai production.

Sau khi cấu hình lần đầu, chạy tại thư mục repo:

```powershell
npm run build
powershell -ExecutionPolicy Bypass -File scripts/start-local.ps1
```

Mở http://127.0.0.1:3200 rồi đăng ký tài khoản ứng viên hoặc nhà tuyển dụng. Database mới không chứa tài khoản hoặc tin tuyển dụng mẫu. Chỉ dùng origin này vì backend kiểm tra Origin và CSRF khi ghi dữ liệu.

## Cấu hình và lưu trữ

- `apps/api/.env`: kết nối DB, secret phiên đăng nhập và đường dẫn lưu tệp riêng tư.
- `apps/web/.env.local`: origin của API thật.
- `.local/db-admin.env`: thông tin quản trị DB local; không đưa lên Git hoặc chia sẻ.
- App dùng user riêng chỉ có SELECT/INSERT/UPDATE/DELETE trên `talentflow`.
- `.local/` và các file env được Git bỏ qua. Sao lưu DB bằng công cụ MariaDB trước khi chuyển máy; không xóa `.local/mysql`.

Để thiết lập trên máy mới có XAMPP MariaDB, khởi tạo thư mục `.local/mysql` bằng `mysql_install_db.exe`, chạy mysqld với datadir này, bind `127.0.0.1`, port `33306`, rồi chạy `node scripts/setup-local-db.mjs` đúng một lần. Script từ chối ghi đè database đã có. Các migration hiện tại được áp dụng theo thứ tự 001–005, đổi collation tương thích MariaDB. Không chạy script này trên database dùng chung hoặc production.

## Trạng thái tài khoản

Khách truy cập trang riêng được nhắc đăng nhập/đăng ký theo mục đích của trang. Đăng nhập thành công quay về trang trước đó. API vẫn kiểm tra phiên và quyền độc lập; lớp giao diện không thay thế kiểm soát truy cập phía server. HTTP 503 hoặc lỗi mạng hiển thị trạng thái kết nối lỗi, không giả thành thiếu đăng nhập. Dữ liệu tuyển dụng không dùng fallback mẫu khi API lỗi.

Email xác minh/khôi phục mật khẩu vẫn cần dịch vụ gửi email; database thật không tự cấu hình dịch vụ này.
