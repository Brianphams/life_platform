# TalentFlow — nguyên tắc Spec-Driven Development

1. Mỗi thay đổi bắt đầu bằng spec có requirement ID, acceptance scenarios, plan và tasks. Test truy vết requirement; chỉ đánh dấu hoàn thành khi có bằng chứng chạy.
2. Đích chuyển đổi được người dùng xác nhận: toàn bộ runtime nghiệp vụ sang TypeScript, không giữ PHP. Spec 002 thay thế chiến lược bridge của spec 001; chuyển từng nhóm có kiểm thử, không dual-write. Chỉ xóa bản PHP khi đã đối chiếu đầy đủ chức năng thay thế.
3. Giữ MySQL, UUID, URL hiện có và dữ liệu. Không reset, seed hoặc migrate database đang dùng nếu chưa xác định môi trường.
4. Public DTO dùng allowlist, không có email/CV/session/ứng tuyển. Dữ liệu private không vào public cache/sitemap. Authorization luôn ở server.
5. Next.js + TypeScript cho web; NestJS modular monolith cho API; Python giữ parsing/scoring. TypeScript strict, dependency lockfile, test và build phải qua.
6. Tin DRAFT/CLOSED/hết hạn không được đưa vào discovery/index. Dữ liệu demo không được tự thay thế dữ liệu thật khi backend lỗi.
7. AI phải phân biệt dữ liệu thiếu và không phù hợp; không tự tạo bằng cấp, kinh nghiệm hoặc quyết định tuyển dụng. Có regression test từ audit.
8. Không tuyên bố production-ready khi các P0, integration test hoặc điều kiện vận hành còn mở. Mỗi đợt có cách rollback.
