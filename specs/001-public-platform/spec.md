# 001 — Public recruitment platform

## Mục đích

Người tìm việc xem và lọc tin đang tuyển bằng trang HTML render phía server. Nhà phát triển có một lát cắt Next.js → NestJS → MySQL hoạt động, trong khi luồng tài khoản và mutation vẫn do PHP xử lý.

## Yêu cầu

- **PUB-01**: `/`, `/jobs`, `/jobs/{id}`, `/company/{id}` giữ URL cũ, render tiếng Việt, hiển thị nội dung từ public API; không yêu cầu JS để tìm/lọc/chuyển trang.
- **PUB-02**: discovery chỉ chứa ACTIVE, publishedAt hợp lệ không ở tương lai, chưa expiresAt; thời điểm bằng deadline là hết hạn. DRAFT/CLOSED/không tồn tại trả 404 public. Tin ACTIVE hết hạn trả trang 200 có nhãn hết hạn, không CTA nộp, noindex, không JobPosting.
- **PUB-03**: public API chỉ SELECT với prepared parameters, DTO allowlist, không tăng lượt xem. Filter keyword/location/page giới hạn độ dài và số; sort ổn định. Không nhận `mine` hoặc chuyển sang query private.
- **PUB-04**: title/description/canonical riêng; filtered jobs noindex, pagination self-canonical; missing page HTTP 404. robots/sitemap chỉ bật index khi `SEO_INDEXABLE=true` và `SITE_URL` là HTTPS hợp lệ ngoài localhost.
- **PUB-05**: sitemap tự động chứa trang public và active jobs, phân trang nguồn dữ liệu; không silent truncate. Nếu vượt ngưỡng một sitemap, từ chối rõ để triển khai sitemap index trước mở index. Backend lỗi phải báo lỗi, không giả danh danh sách rỗng hoặc trả sitemap rỗng thành công.
- **PUB-06**: JobPosting chỉ xuất khi đủ dữ liệu từ tin thật. Do schema cũ chưa có địa chỉ chuẩn/remote country và salary period, không bịa các trường này; chưa đủ dữ liệu thì bỏ JobPosting. JSON-LD escape `<` chống script breakout.
- **PUB-07**: `/api/v1`, auth và các route private hiện hữu chuyển tới legacy cùng origin qua allowlist proxy; assets PHP vẫn hoạt động. Không proxy tùy ý host do request cung cấp. Trang job mới dẫn tới trang apply legacy riêng để giữ form nộp thực.
- **PUB-08**: thiếu backend hiển thị lỗi và thao tác thử lại; trang rỗng có hướng dẫn; responsive 360px+, focus/label/skip-link. Không số liệu marketing giả.
- **PUB-09**: unit/HTTP contract test và production build; E2E kiểm tra HTML, filter, expired/draft/missing, robots/sitemap, legacy bridge với fixture server riêng. Fixture không tồn tại trong runtime production.

## Acceptance scenarios

1. Anonymous mở `/jobs?q=React` thấy đúng tin, form giữ query, link chi tiết crawl được và trang filter noindex.
2. Tin chuyển hết hạn biến mất khỏi listing và sitemap; URL cũ còn thông báo hết hạn nhưng không thể bấm apply.
3. Người lạ đoán UUID draft chỉ nhận 404; payload public không có createdBy, applicants, email, CV hoặc password.
4. Company có các tin hết hạn và còn hạn chỉ hiển thị tin còn hạn; không trả posts/member PII.
5. API/DB hỏng làm request lỗi rõ; không nạp demo hoặc giả “0 việc làm”.
6. Nhấn nộp hồ sơ vào `/legacy/jobs/{id}`, proxy về PHP `/jobs/{id}` để dùng flow cũ; cookie/CSRF giữ cùng origin.
7. Build có thể chạy khi MySQL chưa bật; fetch chỉ diễn ra lúc request. API readiness kiểm tra DB thực, health liveness độc lập.

## Ngoài phạm vi đợt 001

Chuyển auth/mutations, sửa toàn bộ P0 legacy, thêm AI provider, import dữ liệu, production rollout, keyword research và hứa hẹn traffic. Những phần này theo specs tiếp theo và là điều kiện chặn production, không bị bỏ khỏi roadmap.
