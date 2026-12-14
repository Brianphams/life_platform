# Tài Liệu Danh Sách Chức Năng & Phân Công 4 Thành Viên — HMB Life

> **Dự án:** HMB Life (`life_platform`) — Nền tảng Mạng xã hội Nghề nghiệp, Tuyển dụng, Phỏng vấn AI & Học tập Career Edu Studio  
> **Google Docs trực tuyến:** [HMB Life - Danh sach Chuc nang & Phan cong 4 Thanh vien](https://docs.google.com/document/d/1wLmZnHwPyWNa1kEcPVRyLHF59GsuhkoARrzhXYBPU3s/edit)  
> **Kiến trúc:** Next.js 16 App Router (`apps/web`) + NestJS API (`apps/api`) + Contracts (`packages/contracts`) + MySQL/MariaDB + Unified Single-Process Server (`server.mjs`)

---

## 1. Tổng Quan Phân Công 4 Thành Viên

| Thành viên | Vai trò / Mảng phụ trách | Tỷ trọng | Trang Web chính (`apps/web`) | Controller API chính (`apps/api`) |
| :--- | :--- | :---: | :--- | :--- |
| **Thành viên 1** | Định danh, Hồ sơ & Cộng đồng Mạng xã hội | ~25% | `/auth/*`, `/onboarding`, `/profile`, `/u/[slug]`, `/feed`, `/explore`, `/search`, `/network`, `/messages`, `/notifications`, `/settings/*` | `identity-controller.ts`, `profile-controller.ts`, `social-controller.ts`, `media-controller.ts`, `messaging-controller.ts`, `notification-controller.ts` |
| **Thành viên 2** | Tuyển dụng, CV Studio & Hành trình Ứng viên | ~25% | `/`, `/jobs`, `/jobs/[id]`, `/saved-jobs`, `/external-jobs`, `/cv-builder`, `/goals`, `/applications/*`, `/ai-score/*`, `/recruiter/*` | `recruitment-controller.ts`, `recruitment.ts`, `cv-controller.ts`, `tools-controller.ts`, `repository.ts` |
| **Thành viên 3** | AI, Phỏng vấn thử & Career Edu Studio | ~25% | `/company/[id]` (AI Q&A), `/ai-coach`, `/career-growth` | `intelligence-controller.ts`, `ai-gateway.ts`, `interview-agents.ts`, `edu-studio.ts`, `study-source-extractor.ts`, `study-visual-assets.ts`, `voice-analytics.ts`, `knowledge-pipeline.ts` |
| **Thành viên 4** | B2B Workspace, Thương mại, Admin & Hạ tầng | ~25% | `/workspace`, `/pricing`, `/admin`, `/admin/moderation` | `workspace-controller.ts`, `billing-controller.ts`, `monetization.ts`, `admin-controller.ts`, `platform-assets-controller.ts`, `rbac.ts`, `org-rbac.ts`, `content-safety.ts`, `security.ts`, `worker.ts`, `server.mjs` |

---

## 2. Sơ Đồ Phối Hợp Giữa 4 Phân Hệ

```mermaid
flowchart LR
  M1["Thành viên 1: Định danh, Hồ sơ & Cộng đồng"]
  M2["Thành viên 2: Tuyển dụng, CV & Ứng viên"]
  M3["Thành viên 3: AI, Phỏng vấn & Edu Studio"]
  M4["Thành viên 4: B2B Workspace, Billing, Admin & Hạ tầng"]

  M1 -- "Hồ sơ, Kỹ năng, Thông báo, Chặn" --> M2
  M2 -- "JD, Ứng tuyển -> Luyện phỏng vấn AI" --> M3
  M3 -- "Huy hiệu kỹ năng Edu -> Hồ sơ" --> M1
  M4 -- "Bộ lọc an toàn 2 tầng, Duyệt DN, Quảng cáo" --> M1
  M4 -- "Duyệt tin, Đẩy tin BOOST_JOB, Worker" --> M2
  M4 -- "Quota gói AI, Cấu hình Gemini/OpenAI, Tài liệu nội bộ" --> M3
```

---

## 3. Danh Sách Chức Năng Chi Tiết Theo Từng Thành Viên

### Thành viên 1 — Định danh, Hồ sơ cá nhân & Cộng đồng Mạng xã hội

| Mã | Nhóm chức năng | Mô tả chi tiết | Route Web / API chính | Ưu tiên |
| :---: | :--- | :--- | :--- | :---: |
| **F1.1** | Xác thực & Phiên đăng nhập | Đăng ký, đăng nhập (email / `@username`), đăng xuất, làm mới token, đổi mật khẩu, quên/đặt lại mật khẩu, xác minh email, đăng ký thiết bị đẩy | `/auth/[mode]` · `/api/v1/auth/*` | Cao |
| **F1.2** | Quản lý `@handle` | Kiểm tra khả dụng, gợi ý handle thông minh từ họ tên/email, đổi handle và chuyển hướng handle cũ trong 30 ngày | `/auth/sign-up`, `/profile` · `GET /auth/handle-check`, `PATCH /auth/handle` | Trung bình |
| **F1.3** | Hồ sơ cá nhân & Onboarding | Checklist hoàn thiện hồ sơ (tính % và điểm sẵn sàng), quản lý họ tên, chức danh, giới thiệu, địa điểm, ảnh đại diện/ảnh bìa, kinh nghiệm, học vấn, chứng chỉ, dự án, kỹ năng, liên kết MXH | `/profile`, `/onboarding` · `/api/v1/users/me/*`, `/api/v1/files/media` | Cao |
| **F1.4** | Hồ sơ công khai (`/u/[slug]`) | Hiển thị hồ sơ chuẩn Facebook/LinkedIn kèm huy hiệu xác minh, hạng sao (`Star Tier`), huy hiệu Edu, danh sách bài viết, số người theo dõi/đang theo dõi | `/u/[slug]` · `GET /api/v1/social/profile/:slug` | Cao |
| **F1.5** | Bảng tin & Tương tác cộng đồng | Đăng bài kèm tối đa 10 ảnh, 7 mức hiển thị (`PUBLIC`, `CONNECTIONS`, `CONNECTIONS_EXCEPT`, `SPECIFIC_USERS`, `CUSTOM_LIST`, `COMPANY_INTERNAL`, `PRIVATE`), danh sách người xem tùy chỉnh, xếp hạng thông minh, trộn bài tài trợ, bình luận lồng cấp, 9 cảm xúc, ẩn bài, báo cáo vi phạm | `/feed` · `/api/v1/feed`, `/api/v1/social/posts/*`, `/api/v1/social/audience-lists` | Cao |
| **F1.6** | Khám phá & Tìm kiếm toàn nền tảng | Xu hướng hashtag, công ty/việc làm/khóa học nổi bật; tìm kiếm 6 danh mục (Mọi người, Doanh nghiệp, Việc làm, Bài viết, Nhóm chat, Khóa học) kèm đếm số lượng trực tiếp | `/explore`, `/search` · `GET /api/v1/explore`, `GET /api/v1/search` | Trung bình |
| **F1.7** | Mạng lưới kết nối & Theo dõi | Gợi ý kết nối PYMK (Adamic-Adar + kỹ năng + công ty/trường chung), gửi/chấp nhận/hủy kết nối, chặn/gỡ chặn 1 chiều an toàn, theo dõi/bỏ theo dõi | `/network` · `/api/v1/social/connections/*`, `/api/v1/social/users/:id/follow*` | Cao |
| **F1.8** | Nhắn tin trực tiếp & Nhóm chat | Chat 1-1 & nhóm (tối đa 50 thành viên), thư mục `Inbox`/`Request`/`Archived`, ghim/tắt tiếng, đánh dấu đã đọc, trạng thái online (`heartbeat`) & đang gõ (`typing`), tìm kiếm tin nhắn | `/messages` · `/api/v1/messages/*`, `POST /api/v1/presence/heartbeat` | Cao |
| **F1.9** | Thông báo & Cài đặt cá nhân | Trung tâm thông báo, đọc từng mục / đọc tất cả; cài đặt quyền riêng tư (`PUBLIC`/`CONNECTIONS`/`PRIVATE`, quyền nhắn tin), giao diện 5 bảng màu, Sáng/Tối/Hệ thống & hiệu ứng thích ứng 3 cấp độ phần cứng (`full`/`balanced`/`lite`) | `/notifications`, `/settings/*` · `/api/v1/notifications/*`, `/api/v1/privacy/settings`, `/api/v1/users/me/appearance` | Trung bình |

---

### Thành viên 2 — Tuyển dụng, CV Studio & Hành trình Ứng viên

| Mã | Nhóm chức năng | Mô tả chi tiết | Route Web / API chính | Ưu tiên |
| :---: | :--- | :--- | :--- | :---: |
| **F2.1** | Trang chủ & Khám phá Việc làm | Landing page, Hero Carousel tối ưu ảnh mobile/desktop, thống kê nổi bật, tìm kiếm & lọc việc làm (từ khóa, địa điểm, công ty, phân trang), hiển thị ưu tiên tin đẩy `BOOST_JOB`/VIP | `/`, `/jobs`, `/jobs/[id]` · `/api/public/v1/jobs*`, `GET /api/v1/public-highlights`, `GET /api/v1/jobs/:id` | Cao |
| **F2.2** | Lưu tin, Gợi ý & Cảnh báo việc làm | Lưu/bỏ lưu việc làm, danh sách tin đã lưu, gợi ý việc làm theo kỹ năng hồ sơ, tạo/sửa/xóa cảnh báo việc làm (`INSTANT`/`DAILY`/`WEEKLY`) | `/saved-jobs` · `POST/DELETE /api/v1/jobs/:id/save`, `/api/v1/users/me/saved-jobs*`, `/api/v1/job-alerts*`, `GET /api/v1/recommendations/jobs` | Trung bình |
| **F2.3** | Việc làm tổng hợp nguồn ngoài | Duyệt, lọc, lưu việc làm thu thập từ TopCV, VietnamWorks, ITviec, CareerViet; sàng lọc độ khớp CV với JD ngoài | `/external-jobs` · `/api/v1/external-jobs*` | Trung bình |
| **F2.4** | Quản lý tệp CV & Tự điền hồ sơ | Tải lên PDF/DOCX (giới hạn 3 MB/tệp, tối đa 15 CV / 30 MB/user, lưu `LONGBLOB` MySQL), đặt CV chính, xóa CV chưa ứng tuyển, trích xuất text & Autofill kỹ năng/ngôn ngữ/chứng chỉ vào hồ sơ | `/cv-builder` · `/api/v1/users/me/cv*`, `GET /api/v1/files/:key` | Cao |
| **F2.5** | Trình tạo CV (CV Studio) | Tạo, chỉnh sửa, nhân bản & lưu nhiều phiên bản CV từ 20+ mẫu chuyên nghiệp; gợi ý nâng cấp câu thành tích (`enhance-bullet`) | `/cv-builder` · `/api/v1/users/me/generated-cv*`, `POST /api/v1/cv-studio/enhance-bullet` | Cao |
| **F2.6** | Mục tiêu nghề nghiệp | Thiết lập mục tiêu vị trí/lương/công ty, danh sách cột mốc (`milestones`), tự tính % tiến độ và lời khuyên phát triển | `/goals` · `/api/v1/users/me/goals*` | Thấp |
| **F2.7** | Ứng tuyển & Theo dõi trạng thái | Nộp hồ sơ bằng CV, tự động gán HR ít tải nhất & SLA 48h, rút hồ sơ, nộp lại, theo dõi lịch sử trạng thái, nhận lịch phỏng vấn, đồng ý/từ chối Offer, xem điểm sàng lọc AI | `/applications`, `/applications/[id]`, `/ai-score/*` · `/api/v1/applications/*`, `GET /api/v1/tasks/:id` | Cao |
| **F2.8** | Cổng Nhà tuyển dụng cơ bản | Tạo/chỉnh sửa/đóng/mở tin tuyển dụng (qua bộ lọc an toàn & kiểm tra duyệt tổ chức), xem danh sách ứng viên theo tin, chuyển trạng thái, đặt lịch phỏng vấn, gửi Offer, chạy lại sàng lọc AI (`rescreen`), thống kê tuyển dụng | `/recruiter/dashboard`, `/recruiter/jobs/new`, `/recruiter/analytics`, `/applications/job/[id]` · `/api/v1/jobs*`, `/api/v1/recruiter/jobs`, `/api/v1/companies/:id/analytics` | Cao |

---

### Thành viên 3 — AI, Phỏng vấn thử & Học tập Career Edu Studio

| Mã | Nhóm chức năng | Mô tả chi tiết | Route Web / API chính | Ưu tiên |
| :---: | :--- | :--- | :--- | :---: |
| **F3.1** | Trí tuệ Doanh nghiệp (Company RAG) | Xem hồ sơ tri thức công ty theo chủ đề & cấp độ tin cậy; hỏi đáp AI có trích dẫn nguồn + cơ chế từ chối trả lời khi thiếu dữ liệu (`abstain`) + cache ngữ nghĩa; tạo bản **Tóm tắt 3 phút trước phỏng vấn** | `/company/[id]` · `GET /companies/:id/intelligence`, `POST /companies/:id/ask`, `GET /companies/:id/brief` | Cao |
| **F3.2** | Chia sẻ quy trình phỏng vấn & Đánh giá AI | Xem thống kê vòng phỏng vấn/độ khó/ngày phản hồi, gửi bài chia sẻ quy trình phỏng vấn (tự lọc PII & chống prompt injection, chờ duyệt), chấm hữu ích (`+1`/`-1`) cho phản hồi AI | `/company/[id]` · `GET/POST /companies/:id/interview-reports`, `POST /ai/feedback` | Trung bình |
| **F3.3** | Ngân hàng câu hỏi & Phỏng vấn thử cá nhân hóa | Duyệt ngân hàng câu hỏi theo ngành/cấp bậc/loại; tạo phiên phỏng vấn 3–8 câu cá nhân hóa theo JD + công ty + CV ứng viên; chấm điểm theo rubric 4 tiêu chí, chẩn đoán lỗ hổng kỹ năng | `/ai-coach`, `/career-growth` · `/api/v1/interview/catalog`, `/interview/questions`, `/interview/context`, `/interview/sessions*` | Cao |
| **F3.4** | Luyện nhanh & Bài học 5 phút (Micro-lesson) | Chấm nhanh 1 câu hỏi đơn lẻ (`quick-evaluate`), sinh bài học bù đắp lỗ hổng 5 phút + mini-quiz kiểm tra ngay trong phiên phỏng vấn và mở khóa thi lại | `/career-growth` · `POST /interview/quick-evaluate`, `POST /interview/quick-micro-lesson`, `.../micro-lesson`, `.../complete-micro-lesson` | Cao |
| **F3.5** | Phỏng vấn bằng giọng nói (Voice STT/TTS) | Ghi âm trả lời chuyển chữ bằng Gemini Audio (không lưu file âm thanh, ẩn PII), phân tích nhịp nói/tốc độ/khoảng lặng (`voiceMetrics`), đọc câu hỏi bằng giọng Việt AI (TTS có cache đĩa & fallback trình duyệt) | `/career-growth` · `GET /interview/voice/config`, `POST /interview/voice/transcribe`, `POST /interview/voice/speak` | Trung bình |
| **F3.6** | Career Edu Studio (Kiểu NotebookLM) | Danh sách khóa học công khai, khóa học nội bộ & bộ ôn tập riêng; học qua slide tương tác, đánh dấu mốc thành thạo/yếu, thẻ ghi nhớ, kiểm tra cuối khóa cấp huy hiệu kỹ năng | `/career-growth` · `GET /career-edu/courses`, `GET /courses/:id/studio`, `POST /courses/:id/complete`, `POST /courses/:id/milestones` | Cao |
| **F3.7** | Bôi đen hỏi AI (SSE Stream), Highlight & Spaced Review | Bôi đen đoạn text trên slide/PDF để giải thích/lấy ví dụ/tóm gọn dạng streaming SSE; lưu highlight 4 màu + ghi chú; hỏi sâu (`dig-deeper`); luyện điểm yếu (`weak-drill`); hàng đợi ôn tập ngắt quãng (`review-queue`) | `/career-growth` · `POST /courses/:id/highlight-ask*`, `/highlights*`, `/dig-deeper`, `/weak-drill*`, `GET /career-edu/review-queue` | Cao |
| **F3.8** | Tạo Study Deck từ tài liệu & Trợ lý Hội nhập AI | Trích xuất PDF, PPTX, DOCX, XLSX, CSV, TXT/MD, HTML, JSON, ảnh slide & URL web (chống SSRF/ZIP bomb/SVG XSS); bảo toàn trang slide gốc + phân quyền chủ sở hữu; Trợ lý AI Hội nhập (`Onboarding Coach`) hỏi đáp tài liệu nội bộ công ty | `/career-growth`, `/onboarding` · `POST /study-decks/extract-source`, `POST /study-decks/generate`, `DELETE /study-decks/:id`, `GET /career-edu/assets/:sha256/:fileName`, `/onboarding/:id/coach-meta`, `/onboarding/:id/ask` | Cao |

---

### Thành viên 4 — Không gian Doanh nghiệp B2B, Thương mại, Admin & Hạ tầng

| Mã | Nhóm chức năng | Mô tả chi tiết | Route Web / API chính | Ưu tiên |
| :---: | :--- | :--- | :--- | :---: |
| **F4.1** | Quản trị Tổ chức & Org RBAC 10 quyền | Đăng ký tổ chức mới, cập nhật hồ sơ công ty, quản lý thành viên theo 6 vai trò chuẩn (`OWNER`, `ADMIN`, `HR_MANAGER`, `RECRUITER`, `INTERVIEWER`, `TRAINER`) và phân quyền chi tiết 10 quyền tổ chức; mời/thu hồi/phản hồi lời mời an toàn | `/workspace` · `/api/v1/workspace/org-rbac/catalog`, `/workspace/my-invitations`, `/workspace/invitations/:id/respond`, `/workspace/companies/:id/overview`, `/invitations*`, `/members*` | Cao |
| **F4.2** | Vận hành HR, Scorecard, LMS & Hội nhập 30-60-90 | Bảng hiệu suất từng HR & cảnh báo quá hạn SLA 48h, giao HR phụ trách ứng viên, tạo bộ câu hỏi HR Interview Kit, chấm Interview Scorecard, tải tài liệu nội bộ RAG, tạo khóa học nội bộ (`Company LMS`) và quản lý lộ trình hội nhập 30-60-90 ngày | `/workspace` · `PATCH /applications/:id/assign`, `POST /applications/:id/scorecards`, `/internal-docs*`, `/onboardings*`, `/interview-kit`, `POST /courses` | Cao |
| **F4.3** | Thương mại, Gói dịch vụ & Ví Doanh nghiệp | Bảng giá gói B2C/B2B, theo dõi hạn mức AI theo gói, đặt đơn VietQR, yêu cầu nạp Ví Doanh nghiệp (chờ Admin đối soát), nâng cấp B2B bằng số dư ví | `/pricing`, `/workspace` · `/api/v1/billing/plans`, `/billing/me`, `/billing/orders`, `POST /workspace/companies/:id/wallet/topup` | Cao |
| **F4.4** | Quảng cáo tự phục vụ & Đấu giá GSP | Tạo/bật/tắt chiến dịch `BOOST_JOB` và `SPONSORED_POST`, kiểm soát click chống gian lận/rút ví, đấu giá GSP, thống kê hiển thị/click/chuyển đổi & biểu đồ ROI 14 ngày | `/workspace` · `POST /workspace/companies/:id/campaigns`, `PATCH /campaigns/:id/status`, `POST /campaigns/:id/click` | Trung bình |
| **F4.5** | Cổng Quản trị Admin RBAC & Kiểm duyệt | Tổng quan KPI, phân quyền **Admin RBAC 10 quyền** (Super Admin & Sub-admin), quản lý tài khoản/xác minh/hạng sao `Star Tiers`, duyệt tổ chức/bài viết/việc làm, xử lý báo cáo vi phạm & yêu cầu khôi phục mật khẩu, Audit Log | `/admin`, `/admin/moderation` · `/api/v1/admin/overview`, `/rbac/catalog`, `/users*`, `/star-tiers/*`, `/companies*`, `/posts*`, `/jobs*`, `/moderation/*`, `/admin/audit` | Cao |
| **F4.6** | Bộ lọc An toàn 2 tầng, Cấu hình AI & Pipeline | Cấu hình & kiểm thử bộ lọc nội dung 2 tầng (Rule + AI) và nhật ký chặn; quản trị cấu hình AI (Gemini/OpenAI, mã hóa key AES-256-GCM), AI Telemetry, AI Cache; vận hành Pipeline crawl tri thức công ty & duyệt báo cáo phỏng vấn | `/admin` · `/admin/safety-*`, `/admin/ai-*`, `/admin/pipeline*`, `/admin/interview-reports*` | Cao |
| **F4.7** | Quản trị Thương mại, Thương hiệu & Thư viện Logo | Duyệt đơn VietQR/nạp ví, cấp gói miễn phí, sửa giá/quota gói, duyệt & ghim quảng cáo VIP Hot; cấu hình tên thương hiệu, logo Sáng/Tối, ngân hàng VietQR, thư viện Logo/Preset & kiểm tra sức khỏe hệ thống | `/admin` · `/admin/billing/*`, `/admin/monetization`, `/admin/campaigns/:id`, `/admin/system/*`, `/admin/assets*`, `GET /assets/library` | Trung bình |
| **F4.8** | Hạ tầng, Bảo mật & Triển khai Hostinger | Máy chủ hợp nhất `server.mjs` (Single-listen LiteSpeed), Worker nền (`SCREEN`, `CRAWL`, `ALERTS`), bảo mật toàn hệ thống (CSP Sandbox, CSRF, AES-256-GCM, SSRF/XSS/IDOR/RBAC), bộ sinh SQL 1-click phpMyAdmin, bộ đóng gói ZIP & kiểm thử bảo mật tự động | `server.mjs`, `apps/web/proxy.ts`, `worker.ts`, `scripts/build-hostinger-*.mjs`, `tests/typescript/hostinger-security.test.mjs` | Cao |

---

## 4. Checklist Bàn Giao & Nghiệm Thu Cho 4 Thành Viên

- [ ] **Thành viên 1:** Đăng ký/đăng nhập/đổi mật khẩu/handle ổn định; hồ sơ công khai hiển thị đúng quyền riêng tư; đăng bài 7 chế độ hiển thị đúng ACL; người bị `BLOCKED` không tự gỡ chặn; nhắn tin nhóm chỉ `OWNER`/`ADMIN` được đổi tên & thêm thành viên.
- [ ] **Thành viên 2:** Tìm/lọc/lưu/cảnh báo việc làm hoạt động mượt; tải lên CV tuân thủ giới hạn 15 CV / 30 MB; Autofill & CV Studio xuất đúng mẫu; quy trình ứng tuyển → phỏng vấn → Offer chạy khép kín; ứng viên không thấy Scorecard nội bộ HR.
- [ ] **Thành viên 3:** Company RAG & Tóm tắt 3 phút trả lời có trích dẫn nguồn, không lộ tài liệu `INTERNAL`; Phỏng vấn thử + Voice STT/TTS + Micro-lesson trừ quota AI đúng gói; Edu Studio bôi đen SSE stream ổn định; Study Deck chặn `.svg` và kiểm soát quyền sở hữu theo user.
- [ ] **Thành viên 4:** Org RBAC & Admin RBAC không thể leo thang đặc quyền; nạp ví tạo đơn `PENDING` chờ Admin duyệt; quảng cáo không chiếm bài riêng tư và chặn spam click; `npm run build`, bộ test `hostinger-security.test.mjs` và gói ZIP Hostinger vượt qua kiểm tra 0 lỗ hổng / 0 rò rỉ bí mật.
