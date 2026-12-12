# Verification — SDD 001

Ngày: 18/10/2026 (Asia/Saigon). Nhánh: `codex/sdd-public-platform`. Trạng thái: implementation và kiểm thử với fixture hoàn thành; **production gate chưa đóng**.

## Kết quả đã chạy

| Kiểm tra | Kết quả |
|---|---|
| `npm test` | 7 test pass: eligibility, query validation, DTO, SEO configuration, schema safety, Nest HTTP, SQL construction |
| Next production build | Pass; home/jobs/job/company/robots/sitemap/proxy là dynamic server routes |
| `npm run typecheck` | Pass trên contracts/API/web |
| `npm run test:web` | **39 checks pass** qua Next production + Nest thật, repository fixture + legacy HTTP stub |
| Browser | Edge headless, 1365×900, 390×844, 360×800; 4 route chính không tràn ngang; search/empty/error/retry hoạt động; không có JS exception ở luồng bình thường |
| Visual review | Đã xem screenshot desktop 1365 và mobile 390, giữ palette TalentFlow; screenshot là dữ liệu kiểm thử |
| `npm audit --omit=dev --audit-level=high` | 0 vulnerabilities được npm báo ở dependency runtime tại thời điểm chạy |

## Truy vết yêu cầu

| Requirement | Bằng chứng |
|---|---|
| PUB-01 | HTTP HTML có nội dung; filter React không cần JS; form browser dẫn tới kết quả |
| PUB-02 | Test deadline bằng now, future publication, draft/closed; expired detail no CTA; draft HTTP404 |
| PUB-03 | DTO không chứa PRIVATE/email/createdBy; query bounds; SQL placeholders và điều kiện expiry; namespace không expose legacy auth |
| PUB-04 | Canonical pagination, noindex filter/expired, robots cấu hình domain, HTTP404; staging mặc định không index |
| PUB-05 | 106 job fixture → sitemap 109 URL gồm home/jobs/company; có page 2; không draft/expired; outage trả lỗi thay vì sitemap rỗng thành công |
| PUB-06 | Không tạo schema địa chỉ giả, không schema hết hạn, JSON-LD escape script; data legacy chưa đủ địa chỉ nên trang thật chưa xuất JobPosting |
| PUB-07 | URL bridge đúng, noindex, Set-Cookie, POST/body/cookie/CSRF, multipart, 413 khi quá 12 MiB, đường dẫn ngoài allowlist bị từ chối |
| PUB-08 | Responsive, empty state, error state và reload retry sau backend phục hồi; kiểm tra ảnh thủ công |
| PUB-09 | Contract/API/HTTP/browser suite chạy được; fixture chỉ ở tests, runtime không tự dùng demo |

Test source ở `tests/typescript/`. Screenshot và JSON kết quả ở `test-results/` (gitignored). Những kết quả này không chứng minh độ chính xác của AI hoặc mọi chức năng legacy.

## Giới hạn và gate còn mở

1. Chưa kết nối MySQL test thật: SQL được kiểm tra qua stub, chưa xác nhận execution plan/collation/load/runtime DB.
2. Proxy thử với HTTP stub, chưa login/apply/upload bằng PHP + DB thật; trusted client IP/rate limiter là gate riêng.
3. Chưa chuyển auth, profile private, CV/PDF, ATS mutation, worker, social, messaging hoặc AI sang TypeScript.
4. Các lỗi P0 và scorer trong audit vẫn cần specs 002/003; không mở production với cấu hình hiện tại.
5. JobPosting đang bị gate do chưa có địa chỉ chuẩn; sitemap giới hạn 49.000 URL và chưa có snapshot/cursor chống thay đổi inventory giữa các trang.
6. Không có dữ liệu CWV/Search Console thực, không công bố tăng traffic hoặc số Lighthouse.
7. Workflow CI đã thêm nhưng chưa chạy trên GitHub; các kết quả trên là chạy cục bộ.

## Các quyết định được kiểm chứng

- External rewrite không giữ header bảo vệ trong ca test → dùng proxy route handler explicit allowlist và header sau upstream.
- Reset error boundary không làm mới dữ liệu server trong ca outage → nút Thử lại tải lại request trang public, giữ URL/filter và phục hồi thành công.
- Không thêm data seed/mock vào production để tạo cảm giác app chạy đầy đủ. Thiếu DB/API trả lỗi rõ.
