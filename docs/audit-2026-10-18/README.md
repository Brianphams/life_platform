# TalentFlow — audit và kế hoạch chuyển đổi

Ngày đánh giá: **18/10/2026, Asia/Saigon**. Repository: `abuhmhai/CV-Screening`, nhánh `main`, commit `83bc120a7ddb5e56eda21f89ec8d7d13c460ce23`.

Đề xuất: **Next.js + React + TypeScript, NestJS modular monolith, MySQL, giữ Python FastAPI cho AI**. Chuyển từng nhóm chức năng, giữ URL và dữ liệu hiện tại. Không đổi database đồng thời với việc viết lại backend. React là lớp giao diện; vẫn cần backend cho xác thực, phân quyền, dữ liệu, hàng đợi và tệp CV.

Đây là bản đánh giá và kế hoạch theo phạm vi đã chốt; chưa chuyển mã nghiệp vụ hoặc triển khai hệ thống mới.

| Tài liệu | Nội dung |
|---|---|
| [01 — Audit](<C:/Users/baoph/Documents/ChatGPT/New project/CV-Screening/docs/audit-2026-10-18/01-audit.md>) | Chức năng hiện tại, bằng chứng, vấn đề theo mức ưu tiên, giới hạn kiểm chứng |
| [02 — SEO](<C:/Users/baoph/Documents/ChatGPT/New project/CV-Screening/docs/audit-2026-10-18/02-seo-plan.md>) | Chính sách index, dữ liệu việc làm, nội dung, hiệu năng, đo lường và lịch triển khai |
| [03 — Chuyển đổi và AI](<C:/Users/baoph/Documents/ChatGPT/New project/CV-Screening/docs/audit-2026-10-18/03-migration-and-ai.md>) | So sánh stack, kiến trúc, migration dữ liệu/auth/queue, backlog, nghiệm thu và rollback |

Ưu tiên trước triển khai: sửa xác minh email, phân tách dữ liệu public/private, kiểm soát AI service, sửa parser CV và dữ liệu việc làm hết hạn/demo. Các vấn đề này không tự biến mất khi chuyển sang React.

Kiểm chứng thực hiện: **78 tệp PHP qua kiểm tra cú pháp trên PHP 8.2; 7 tệp JS qua `node --check`; 5 test Python có sẵn pass**. Suite PHP dừng vì yêu cầu PHP 7.4; full suite Python thiếu `python-docx`. Chưa chạy MySQL integration, browser E2E, OAuth, email hoặc đo website production. Không sử dụng các số liệu pass trong báo cáo cũ như kết quả của lần audit này.
