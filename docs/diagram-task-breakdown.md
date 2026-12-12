# Tài liệu Phân rã Tác vụ Vẽ Biểu đồ Chi tiết — Hệ thống HMB Life

Tài liệu này chia nhỏ toàn bộ hệ thống **HMB Life** thành **24 tác vụ độc lập (`T01` – `T24`)** thuộc **6 nhóm nghiệp vụ** để bạn có thể yêu cầu vẽ **từng tác vụ một** (xuất riêng từng file `.png`, `.svg`, `.drawio`) thay vì gom chung toàn hệ thống vào một sơ đồ lớn.

> **Cách sử dụng:** Chỉ cần nhắn mã tác vụ bạn muốn vẽ tiếp theo (ví dụ: *"Vẽ T01"*, *"Làm T01 và T02"*, hoặc *"Vẽ Sequence và Activity cho T13"*). Mỗi lần hoàn tất, mình sẽ đánh dấu `[x]` và gắn link tệp ảnh/Draw.io ngay tại bảng tiến độ.

---

## Bảng Tổng quan Tiến độ 24 Tác vụ

| Mã | Tên tác vụ | Nhóm | Biểu đồ nên vẽ | Trạng thái |
| :--- | :--- | :--- | :--- | :---: |
| **T01** | Đăng ký tài khoản mới | A. Xác thực & Hồ sơ | Activity · Sequence · ER con | `[x]` (`docs/diagrams/t01-register/`) |
| **T02** | Đăng nhập, Làm mới phiên & Đăng xuất | A. Xác thực & Hồ sơ | Activity · Sequence · ER con | `[x]` (`docs/diagrams/t02-login-session/`) |
| **T03** | Khôi phục & Đổi mật khẩu | A. Xác thực & Hồ sơ | Activity · Sequence · ER con | `[x]` (`docs/diagrams/t03-password-recovery/`) |
| **T04** | Quản lý hồ sơ cá nhân, Mục tiêu & Giao diện | A. Xác thực & Hồ sơ | Activity · Sequence · ER con | `[x]` (`docs/diagrams/t04-profile-goals/`) |
| **T05** | Tìm kiếm đa danh mục & Khám phá | B. Cộng đồng & Giao tiếp | Activity · Sequence · ER con | `[x]` (`docs/diagrams/t05-search-explore/`) |
| **T06** | Đăng bài, Bộ lọc an toàn 2 tầng & Tương tác | B. Cộng đồng & Giao tiếp | Activity · Sequence · ER con | `[x]` (`docs/diagrams/t06-post-safety-feed/`) |
| **T07** | Kết nối mạng lưới & Theo dõi (Followers/Following) | B. Cộng đồng & Giao tiếp | Activity · Sequence · ER con | `[x]` (`docs/diagrams/t07-network-follows/`) |
| **T08** | Nhắn tin 1-1 & Quản lý nhóm trò chuyện | B. Cộng đồng & Giao tiếp | Activity · Sequence · ER con | `[x]` (`docs/diagrams/t08-messaging-groups/`) |
| **T09** | Tạo, Tải lên & Tối ưu CV với AI Studio | C. CV, Ứng tuyển & RAG | Activity · Sequence · ER con | `[x]` (`docs/diagrams/t09-cv-studio/`) |
| **T10** | Ứng tuyển việc làm, Lưu tin & Theo dõi trạng thái | C. CV, Ứng tuyển & RAG | Activity · Sequence · ER con | `[x]` (`docs/diagrams/t10-apply-tracking/`) |
| **T11** | Hỏi đáp tri thức doanh nghiệp công khai (Company RAG) | C. CV, Ứng tuyển & RAG | Activity · Sequence · ER con | `[x]` (`docs/diagrams/t11-company-rag/`) |
| **T12** | Lộ trình hội nhập 30–60–90 ngày & Trợ lý Sổ tay nội bộ | C. CV, Ứng tuyển & RAG | Activity · Sequence · ER con | `[x]` (`docs/diagrams/t12-onboarding-coach/`) |
| **T13** | Phỏng vấn thử AI & Ôn nhanh 1 câu (Giọng nói / Chữ) | D. Phỏng vấn AI & Edu | Activity · Sequence · ER con | `[x]` (`docs/diagrams/t13-ai-interview/`) |
| **T14** | Tạo bộ Slide NotebookLM đa nguồn (Giữ hình gốc & Embed) | D. Phỏng vấn AI & Edu | Activity · Sequence · ER con | `[x]` (`docs/diagrams/t14-notebook-slides/`) |
| **T15** | Học tương tác: Cây kiến thức, Gia sư AI Stream & Quiz | D. Phỏng vấn AI & Edu | Activity · Sequence · ER con | `[x]` (`docs/diagrams/t15-interactive-edu/`) |
| **T16** | Khởi tạo Doanh nghiệp, Mời nhân sự & Phân quyền Org RBAC | E. Doanh nghiệp & HR | Activity · Sequence · ER con | `[x]` (`docs/diagrams/t16-org-rbac/`) |
| **T17** | Đăng tin tuyển dụng & Sàng lọc CV tự động bằng AI | E. Doanh nghiệp & HR | Activity · Sequence · ER con | `[x]` (`docs/diagrams/t17-jobs-ai-screening/`) |
| **T18** | Điều phối HR (SLA), HR Kit, Chấm Scorecard & Gửi Offer | E. Doanh nghiệp & HR | Activity · Sequence · ER con | `[x]` (`docs/diagrams/t18-hr-sla-kit-offer/`) |
| **T19** | Quản lý Tài liệu hội nhập nội bộ & Đào tạo Company LMS | E. Doanh nghiệp & HR | Activity · Sequence · ER con | `[x]` (`docs/diagrams/t19-internal-docs-lms/`) |
| **T20** | Nạp ví doanh nghiệp, Chạy Quảng cáo VIP & Báo cáo ROI | E. Doanh nghiệp & HR | Activity · Sequence · ER con | `[x]` (`docs/diagrams/t20-wallet-ads-roi/`) |
| **T21** | Nâng cấp gói dịch vụ (B2C/B2B) & Thanh toán VietQR | F. Thanh toán & Quản trị | Activity · Sequence · ER con | `[x]` (`docs/diagrams/t21-billing-vietqr/`) |
| **T22** | Gửi báo cáo vi phạm, Kiểm duyệt & Bộ lọc 2 tầng | F. Thanh toán & Quản trị | Activity · Sequence · ER con | `[x]` (`docs/diagrams/t22-moderation-safety/`) |
| **T23** | Quản trị Thành viên, 2 loại tích & Phân quyền Admin RBAC | F. Thanh toán & Quản trị | Activity · Sequence · ER con | `[x]` (`docs/diagrams/t23-admin-users-rbac/`) |
| **T24** | Duyệt DN / Quảng cáo, Cấu hình AI, Cache & Audit Log | F. Thanh toán & Quản trị | Activity · Sequence · ER con | `[x]` (`docs/diagrams/t24-admin-ops-ai-audit/`) |
| **A01** | Kiến trúc Triển khai, Thành phần & 5 Máy Trạng thái Lõi | Kiến trúc Cấp Hệ thống | Deployment · Component · State | `[x]` (`docs/diagrams/a01-architecture-states/`) |
| **ALL** | **Tài liệu Tổng hợp Báo cáo Đồ án (Master Report — 79 sơ đồ)** | **Toàn hệ thống HMB Life** | **Tổng hợp A01 + T01–T24 + 4 Tổng** | `[x]` (`docs/hmb-life-system-analysis-design-master-report.md`) |

---

## Chi tiết Kỹ thuật từng Tác vụ (Dữ liệu đầu vào chuẩn cho từng Biểu đồ)

### Nhóm A — Xác thực, Tài khoản & Hồ sơ

#### `T01` — Đăng ký tài khoản mới
- **Tác nhân:** Khách vãng lai (`Guest`) · Hệ thống Web/API · Bộ lọc tên an toàn (Tầng 1) · MariaDB.
- **Activity (Luồng & nhánh rẽ):**
  1. Nhập họ tên, email, `@handle` (tùy chọn), mật khẩu & xác nhận mật khẩu.
  2. Kiểm tra định dạng đầu vào & độ mạnh mật khẩu → `[Không hợp lệ]` báo lỗi ngay trên form.
  3. Kiểm tra trùng `@handle` (`GET /api/v1/auth/handle-check`) & trùng email → `[Đã tồn tại]` trả `HTTP 409`.
  4. Quét Bộ lọc tên & handle nhạy cảm/giả mạo Tầng 1 (`content-safety.ts`) → `[Vi phạm]` từ chối ngay (`HTTP 400`).
  5. Băm mật khẩu an toàn, tạo đồng thời bản ghi `users` + `user_profiles` + `privacy_settings` trong 1 transaction.
  6. Tạo phiên đăng nhập (cookie HTTP-only), trả `HTTP 201` và chuyển sang màn hình Onboarding / Bảng tin.
- **Sequence (API thật):** `GET /api/v1/auth/csrf` → `GET /api/v1/auth/handle-check` → `POST /api/v1/auth/register` → *(tùy chọn)* `POST /api/v1/auth/request-verification` → `POST /api/v1/auth/verify-email`.
- **ER con (Bảng liên quan):** `users` (1:1) `user_profiles`, `privacy_settings`, `user_devices`.

#### `T02` — Đăng nhập, Làm mới phiên & Đăng xuất
- **Tác nhân:** Thành viên (`Member`) · Giao diện Web · Máy chủ API · MariaDB.
- **Activity (Luồng & nhánh rẽ):**
  1. Lấy CSRF token (`GET /api/v1/auth/csrf`), nhập email hoặc `@username` + mật khẩu.
  2. Kiểm tra giới hạn tần suất (Rate Limit) chống brute-force → `[Vượt ngưỡng]` trả `HTTP 429`.
  3. Đối chiếu tài khoản trong `users` & so khớp `password_hash` → `[Sai thông tin]` trả `HTTP 401`.
  4. Kiểm tra trạng thái tài khoản (`deleted_at`, `suspended_at`) → `[Bị khóa]` trả `HTTP 403` kèm lý do.
  5. Cấp cặp Access/Refresh cookie, ghi nhận thiết bị (`user_devices`), gọi `GET /api/v1/auth/me` nhận vai trò (`role`, `adminPermissions`, danh sách `companies` để biết có phải `OWNER` doanh nghiệp hay không).
  6. Nhánh làm mới phiên (`POST /api/v1/auth/refresh`) khi token sắp hết hạn & nhánh đăng xuất (`POST /api/v1/auth/logout`) thu hồi cookie.
- **Sequence (API thật):** `GET /api/v1/auth/csrf` → `POST /api/v1/auth/login` → `GET /api/v1/auth/me` → `POST /api/v1/auth/refresh` / `POST /api/v1/auth/logout`.
- **ER con:** `users`, `user_devices`, `company_members`.

#### `T03` — Khôi phục & Đổi mật khẩu
- **Tác nhân:** Khách / Thành viên · Giao diện Web · Máy chủ API · MariaDB.
- **Activity (Luồng & nhánh rẽ):**
  - *Nhánh Quên mật khẩu:* Nhập email → tạo yêu cầu khôi phục có mã xác thực & hạn dùng (`password_recovery_requests`) → xác thực mã & đặt mật khẩu mới (`reset-password`) → `[Mã hết hạn / sai]` báo lỗi → `[Hợp lệ]` cập nhật `password_hash` & thu hồi phiên cũ.
  - *Nhánh Đổi mật khẩu (đã đăng nhập):* Nhập mật khẩu cũ + mới → kiểm tra khớp mật khẩu cũ → cập nhật `password_hash`.
- **Sequence (API thật):** `POST /api/v1/auth/forgot-password` → `POST /api/v1/auth/reset-password` | `POST /api/v1/auth/change-password`.
- **ER con:** `users`, `password_recovery_requests`.

#### `T04` — Quản lý hồ sơ cá nhân, Mục tiêu & Tùy chỉnh giao diện
- **Tác nhân:** Thành viên · Giao diện Web · Máy chủ API · MariaDB.
- **Activity (Luồng & nhánh rẽ):**
  1. Tải hồ sơ hiện tại (`fullName`, `headline`, `about`, `location`, ảnh đại diện/ảnh bìa, danh sách kinh nghiệm, học vấn, dự án, chứng chỉ, kỹ năng).
  2. Chỉnh sửa thông tin → qua Bộ lọc tên an toàn nếu đổi họ tên / `@handle` (`PATCH /api/v1/auth/handle`, lưu `username_redirects`).
  3. Cập nhật mục tiêu sự nghiệp (`career_goals`), quyền riêng tư (`privacy_settings`) hoặc giao diện (`5 gam màu` + `Sáng/Tối/Thiết bị`).
  4. Tự tính lại tỷ lệ hoàn thiện hồ sơ (`profile_completeness`) & lưu đồng bộ.
- **Sequence (API thật):** `GET/PATCH /api/v1/users/me/profile`, `POST/PATCH/DELETE /api/v1/users/me/:collection`, `GET/PATCH /api/v1/users/me/appearance`, `GET/PATCH /api/v1/privacy/settings`, `POST/PATCH /api/v1/users/me/goals`.
- **ER con:** `users`, `user_profiles`, `work_experiences`, `educations`, `projects`, `certifications`, `user_skills`, `skills`, `career_goals`, `privacy_settings`, `username_redirects`.

---

### Nhóm B — Tìm kiếm, Mạng xã hội & Nhắn tin

#### `T05` — Tìm kiếm đa danh mục & Khám phá
- **Tác nhân:** Khách / Thành viên · Web · API · Ranking Engine · MariaDB.
- **Activity:** Nhập từ khóa (gợi ý nhanh ngay trên Header sau 200ms debounce) → nhấn Enter sang `/search` → chọn tab phân loại (*Tất cả / Việc làm / Công ty / Thành viên / Bài viết*) → sắp xếp ưu tiên tin **Quảng cáo VIP** (vương miện) + tài trợ + mức độ liên quan → bấm xem chi tiết.
- **Sequence (API thật):** `GET /api/v1/search?q=...&type=...`, `GET /api/v1/explore`, `GET /api/v1/public-highlights`.
- **ER con:** `jobs`, `companies`, `users`, `user_profiles`, `posts`, `ad_campaigns`.

#### `T06` — Đăng bài, Bộ lọc an toàn 2 tầng & Tương tác bảng tin
- **Tác nhân:** Thành viên · Web · API · Bộ lọc an toàn 2 tầng (Rule Tầng 1 + GPT-5.6 Luna Tầng 2) · MariaDB.
- **Activity (Luồng & nhánh rẽ):**
  1. Soạn bài viết, đính kèm tối đa 10 ảnh, chọn phạm vi hiển thị (`PUBLIC`, `CONNECTIONS`, `SPECIFIC_USERS`, `CONNECTIONS_EXCEPT`, `CUSTOM_LIST`, `COMPANY_INTERNAL`).
  2. Chạy **Bộ lọc Tầng 1 (0ms)**: `[Vùng Đỏ]` chặn ngay (`HTTP 400`, ghi `content_safety_events`) · `[Vùng Xanh]` đăng ngay · `[Vùng Xám 25–69 điểm]` gọi **AI Tầng 2 (`gpt-5.6-luna`, cache 24h)** quyết định *Cho qua* hoặc *Tạm ẩn chờ Admin duyệt*.
  3. Người xem tương tác: thả cảm xúc (`reactions`), bình luận (`comments`), ẩn bài hoặc ghi nhận tín hiệu xếp hạng (`post_engagements`).
- **Sequence (API thật):** `POST /api/v1/social/posts` → `GET /api/v1/feed` → `POST /api/v1/social/posts/:id/reactions` / `comments` / `engagement`, `POST /api/v1/social/audience-lists`.
- **ER con:** `posts`, `comments`, `reactions`, `audience_lists`, `audience_list_members`, `post_audience_rules`, `post_engagements`, `content_safety_events`.

#### `T07` — Kết nối mạng lưới & Theo dõi (Followers / Following)
- **Tác nhân:** Thành viên · Web · API · MariaDB.
- **Activity:** Xem gợi ý đồng nghiệp (`suggestions`) → gửi lời mời kết nối hoặc bấm *Theo dõi* → người nhận chấp nhận / từ chối kết nối (tạo thông báo `notifications`) → bấm trực tiếp vào số *Người theo dõi / Đang theo dõi* trên `/profile` hoặc `/u/[slug]` để mở hộp thoại danh sách, tìm nhanh và theo dõi lại.
- **Sequence (API thật):** `GET /api/v1/social/connections/suggestions`, `POST /api/v1/social/connections`, `PATCH /api/v1/social/connections/:id/status`, `POST/DELETE /api/v1/social/users/:id/follow`, `GET /api/v1/social/users/:id/follows?tab=followers|following`.
- **ER con:** `users`, `connections`, `user_follows`, `connection_dismissals`, `notifications`.

#### `T08` — Nhắn tin 1-1 & Quản lý nhóm trò chuyện
- **Tác nhân:** Thành viên · Web · API · MariaDB.
- **Activity (Luồng & nhánh rẽ):**
  1. Tạo chat 1-1 hoặc **Tạo nhóm** (tối đa 30 thành viên): hệ thống chuẩn hóa danh sách `@handle` hoặc `@email@domain.com` (tự bỏ `@` thừa trước email) → `[Không tìm thấy]` hiển thị thông báo gọn ngay trong hộp thoại (không xô bố cục).
  2. Gửi tin nhắn (`POST /messages`), cập nhật trạng thái đọc (`read`), gõ phím (`typing`), online (`presence/heartbeat`).
  3. Quản lý hội thoại: ghim, tắt thông báo, lưu trữ, phân thư mục (*Hộp thư / Tin nhắn chờ / Lưu trữ*), thêm/gỡ thành viên nhóm, tìm kiếm văn bản trong tin nhắn.
- **Sequence (API thật):** `GET/POST /api/v1/messages/conversations`, `PATCH /api/v1/messages/conversations/:id/state`, `POST /api/v1/messages`, `PATCH .../read`, `GET /api/v1/messages/search`.
- **ER con:** `conversations`, `conversation_participants`, `messages`, `users`.

---

### Nhóm C — CV Studio, Ứng tuyển & Hỏi đáp Doanh nghiệp

#### `T09` — Tạo, Tải lên & Tối ưu CV với AI Studio
- **Tác nhân:** Ứng viên · Web · API · Dịch vụ AI · Lưu trữ tệp & MariaDB.
- **Activity:** Chọn *Tải CV có sẵn (PDF/DOCX)* (bóc tách `extracted_text` + tự điền hồ sơ `autofill`) hoặc *Tạo CV mới bằng CV Studio* → bấm **Nâng cấp gạch đầu dòng bằng AI** (`enhance-bullet`, kiểm tra hạn mức gói `ai_daily_usage`) → chọn CV chính (`is_primary`) & xuất PDF.
- **Sequence (API thật):** `POST /api/v1/users/me/cv`, `POST /api/v1/users/me/cv/:id/autofill`, `PATCH .../primary`, `POST/PATCH /api/v1/users/me/generated-cv`, `POST /api/v1/cv-studio/enhance-bullet`.
- **ER con:** `cv_files`, `stored_files`, `generated_cvs`, `ai_daily_usage`.

#### `T10` — Ứng tuyển việc làm, Lưu tin & Theo dõi trạng thái
- **Tác nhân:** Ứng viên · Web · API · Worker chấm CV · MariaDB.
- **Activity:** Xem chi tiết `/jobs/[id]` → kiểm tra CV đã tải lên (`users/me/cv`) → chọn CV + viết thư giới thiệu → nộp hồ sơ (`POST /applications`) → `[Trùng đơn đang mở]` báo lỗi → `[Hợp lệ]` lưu `applications` + `application_status_history` + thông báo cho HR + đẩy job sàng lọc CV AI ngầm → theo dõi tiến độ trên `/applications` (hoặc lưu tin trên `/saved-jobs`, `/external-jobs`).
- **Sequence (API thật):** `GET /api/v1/jobs/:id`, `GET /api/v1/users/me/cv`, `POST /api/v1/applications`, `GET /api/v1/applications/me`, `POST/DELETE /api/v1/jobs/:id/save`.
- **ER con:** `jobs`, `applications`, `cv_files`, `application_status_history`, `saved_jobs`, `external_jobs`, `notifications`.

#### `T11` — Hỏi đáp tri thức doanh nghiệp công khai (Company RAG)
- **Tác nhân:** Ứng viên / Thành viên · Web · API · AI Gateway · MariaDB.
- **Activity (Luồng & nhánh rẽ):**
  1. Nhập câu hỏi trên `/company/[id]` (hoặc chọn câu hỏi gợi ý).
  2. Hệ thống chỉ truy xuất các mảnh tri thức **công khai** (`visibility='PUBLIC'`) từ `company_knowledge_chunks` + tin tuyển dụng mở (cách ly 100% tài liệu nội bộ!).
  3. Kiểm tra độ khớp bằng chứng → `[Không đủ dữ liệu xác thực]` kích hoạt **Cổng từ chối trung thực (`abstained=true`)** + gợi ý câu hỏi ngược nhà tuyển dụng (0% bịa đặt).
  4. `[Đủ bằng chứng]` kiểm tra `ai_response_cache` → sinh câu trả lời kèm trích dẫn `[S1]`, `[S2]` & thu phản hồi Hữu ích / Chưa chính xác (`ai/feedback`).
- **Sequence (API thật):** `GET /api/v1/companies/:id/intelligence`, `POST /api/v1/companies/:id/ask`, `POST /api/v1/ai/feedback`.
- **ER con:** `companies`, `company_knowledge_chunks`, `jobs`, `ai_response_cache`, `ai_eval_logs`.

#### `T12` — Lộ trình hội nhập 30–60–90 ngày & Trợ lý Sổ tay nội bộ
- **Tác nhân:** Nhân sự mới (đã nhận Offer / thành viên tổ chức) · Web · API · AI Gateway · MariaDB.
- **Activity (Luồng & nhánh rẽ):**
  1. Kiểm tra quyền thành viên đúng doanh nghiệp → `[Ứng viên ngoài / Công ty khác]` chặn cứng `HTTP 403 Forbidden` (0 byte rò rỉ).
  2. Hiển thị checklist hội nhập & mốc 30–60–90 ngày (`employee_onboardings`), cập nhật tiến độ hoàn thành.
  3. Hỏi **Trợ lý Sổ tay nội bộ**: chỉ truy xuất `company_knowledge_chunks` của đúng `company_id` → trả lời kèm trích dẫn nguồn nội bộ hoặc từ chối trung thực khuyên liên hệ HR/Quản lý.
- **Sequence (API thật):** `GET /api/v1/onboarding/:onboardingId/coach-meta`, `POST /api/v1/onboarding/:onboardingId/ask`, `PATCH /api/v1/onboardings/:onboardingId`.
- **ER con:** `employee_onboardings`, `company_members`, `company_knowledge_chunks`, `companies`.

---

### Nhóm D — Luyện phỏng vấn AI & Học tập NotebookLM Studio

#### `T13` — Phỏng vấn thử AI & Ôn nhanh 1 câu (Giọng nói & Văn bản)
- **Tác nhân:** Ứng viên · Web (`VoiceRecorder`) · API · AI Cache & MariaDB · Dịch vụ AI (Gemini / GPT-5.6 Luna).
- **Activity & Sequence:** Đã vẽ bản tổng tại [hmb-life-sequence.png](file:///c:/Users/baoph/Documents/ChatGPT/New%20project/CV-Screening/docs/hmb-life-sequence.png); có thể tách riêng bản *Ôn nhanh 1 câu (`/ai-coach`)* + *Học nhanh 5 phút tại chỗ (`micro-lesson`)* nếu cần.
- **Sequence (API thật):** `POST /api/v1/interview/sessions`, `POST /api/v1/interview/voice/speak` (TTS disk cache), `POST /api/v1/interview/voice/transcribe` (Zero Audio Retention), `POST .../answer`, `POST /api/v1/interview/quick-evaluate`, `POST .../micro-lesson`.
- **ER con:** `interview_sessions`, `interview_turns`, `interview_questions`, `ai_response_cache`, `ai_eval_logs`, `ai_daily_usage`.

#### `T14` — Tạo bộ Slide NotebookLM đa nguồn (Giữ hình ảnh gốc & Embedding)
- **Tác nhân:** Thành viên / Ứng viên · Web (`StudyDeckCreator`) · API (`StudySourceExtractor`) · Dịch vụ AI · MariaDB & Lưu trữ tài sản.
- **Activity (Luồng & nhánh rẽ):**
  1. Tải lên 1–8 tệp tài liệu (`PDF`, `PPTX`, `DOCX`, `XLSX`, ảnh OCR) hoặc dán URL/văn bản.
  2. Xác thực Magic Bytes & lọc bỏ chuỗi tiêm lệnh ẩn (`prompt injection`) → bóc tách nội dung theo từng trang & **lưu giữ nguyên tệp/hình ảnh slide gốc** (`study_source_assets`, khóa `sha256`) để vừa giữ hình gốc vừa bôi đen văn bản trực tiếp.
  3. Sinh bộ Slide cấu trúc, Lời diễn giả, Cây kiến thức & Quiz theo đúng độ dài tài liệu gốc (`study-decks/generate`) + tính toán vector **Embedding 256 chiều** cho từng slide (`study_slide_embeddings`) để tìm ngữ cảnh chuẩn khi hỏi AI.
- **Sequence (API thật):** `POST /api/v1/career-edu/study-decks/extract-source` → `POST /api/v1/career-edu/study-decks/generate` → `GET /api/v1/career-edu/assets/:sha256/:fileName`.
- **ER con:** `user_study_decks`, `study_source_assets`, `study_slide_embeddings`, `ai_response_cache`, `ai_daily_usage`.

#### `T15` — Học tương tác: Cây kiến thức, Bôi đen hỏi Gia sư AI (Stream) & Quiz
- **Tác nhân:** Học viên · Web (`EduStudioPlayer`) · API · AI Streaming · MariaDB.
- **Activity:** Mở khóa học chuẩn hoặc bộ Slide tự tạo → trình chiếu / xem lưới / nghe thuyết minh → **bôi đen đoạn chữ trên slide** để hỏi **Gia sư AI (SSE Streaming)** (tìm ngữ cảnh qua `study_slide_embeddings`, trả luồng chữ tức thì + chip câu hỏi gợi ý) → lưu ghi chú/bôi đậm (`user_study_highlights`) → làm bài Quiz / Ôn yếu (`weak-drill`) → cập nhật thuật toán lặp lại ngắt quãng SM-2-lite (`user_learning_nodes`, `review-queue`) & cấp huy hiệu (`user_course_progress`).
- **Sequence (API thật):** `GET /api/v1/career-edu/courses/:id/studio`, `POST .../highlight-ask/stream`, `POST .../highlights`, `POST .../complete`, `POST .../weak-drill`, `GET /api/v1/career-edu/review-queue`.
- **ER con:** `learning_courses`, `user_study_decks`, `user_course_progress`, `user_learning_nodes`, `user_study_highlights`, `study_slide_embeddings`.

---

### Nhóm E — Không gian Doanh nghiệp, Tuyển dụng & Quảng cáo

#### `T16` — Khởi tạo Doanh nghiệp, Mời nhân sự & Phân quyền tổ chức (Org RBAC)
- **Tác nhân:** Chủ sở hữu (`OWNER`) · Nhân sự được mời · Web · API · MariaDB.
- **Activity:** Đăng ký trang Doanh nghiệp mới (`POST /companies`) → tự động gán `OWNER` (đồng thời bắn `hmb:auth-refresh` để ẩn các mục dành riêng cho Ứng viên khỏi menu) + khởi tạo `company_wallets` → gửi lời mời thành viên (`invitations`) → người được mời chấp nhận/từ chối (`invitations/:id/respond`) → `OWNER` tùy chỉnh ma trận **10 quyền tổ chức (`Org RBAC`)** cho từng nhân sự.
- **Sequence (API thật):** `POST /api/v1/companies`, `GET /api/v1/org-rbac/catalog`, `POST /api/v1/companies/:id/invitations`, `POST /api/v1/invitations/:id/respond`, `PATCH /api/v1/companies/:id/members/:memberId`.
- **ER con:** `companies`, `company_members`, `company_invitations`, `company_wallets`, `notifications`.

#### `T17` — Đăng tin tuyển dụng & Sàng lọc CV tự động bằng AI
- **Tác nhân:** HR / Doanh nghiệp · Web · API · Bộ lọc an toàn · Worker / AI · MariaDB.
- **Activity:** Nhập tiêu đề, mô tả, kỹ năng, mức lương (hoặc *Thỏa thuận*), địa điểm → kiểm tra quyền `ORG_JOBS_MANAGE` + Bộ lọc an toàn 2 tầng → lưu `jobs` → khi có ứng viên nộp đơn (hoặc HR bấm *Chấm lại AI* `rescreen`), hệ thống đối chiếu CV với JD → trả điểm tổng, 4 điểm thành phần, kỹ năng khớp/thiếu & xếp hạng (`ai_screening_results`).
- **Sequence (API thật):** `POST /api/v1/jobs`, `PATCH /api/v1/jobs/:id`, `GET /api/v1/applications/job/:id`, `POST /api/v1/applications/:id/rescreen`.
- **ER con:** `jobs`, `applications`, `cv_files`, `ai_screening_results`, `content_safety_events`.

#### `T18` — Điều phối HR (SLA), HR Kit, Chấm Scorecard & Gửi Offer
- **Tác nhân:** Quản lý tuyển dụng / HR · Ứng viên · Web · API · MariaDB.
- **Activity:** Phân công HR phụ trách từng hồ sơ (`assign`, tính hạn phản hồi SLA 48h) → sinh **Bộ câu hỏi phỏng vấn HR Kit** chuẩn hóa đa ngành (tổng trọng số 100%, 0% thiên kiến) → đặt lịch phỏng vấn (`schedule-interview`) → chấm phiếu **Scorecard** (Kỹ thuật, Giao tiếp, Văn hóa, Khuyến nghị) → gửi **Offer** (`applications/:id/offer`) → Ứng viên chấp nhận/từ chối (`offer/respond`) → tự mở lộ trình Onboarding nếu đồng ý.
- **Sequence (API thật):** `PATCH /api/v1/applications/:id/assign`, `POST /api/v1/workspace/companies/:id/interview-kit`, `POST /api/v1/applications/:id/schedule-interview`, `POST /api/v1/applications/:id/scorecards`, `POST /api/v1/applications/:id/offer`, `POST /api/v1/applications/:id/offer/respond`.
- **ER con:** `applications`, `interview_scorecards`, `offers`, `application_status_history`, `employee_onboardings`.

#### `T19` — Quản lý Tài liệu hội nhập nội bộ & Đào tạo Company LMS
- **Tác nhân:** HR / L&D (`ORG_ONBOARDING_MANAGE`, `ORG_LMS_MANAGE`) · Web · API · MariaDB.
- **Activity:** Tải lên sổ tay hội nhập (`.txt/.md` hoặc nhập trực tiếp) → tách mục tự động & lọc prompt-injection → lưu `company_knowledge_chunks` gắn `visibility='INTERNAL'` (cách ly tuyệt đối với trang công khai) → tạo lộ trình Onboarding 30–60–90 ngày cho nhân sự mới & tạo khóa đào tạo nội bộ (`Company LMS`) gắn `company_id`.
- **Sequence (API thật):** `POST/DELETE /api/v1/workspace/companies/:id/internal-docs`, `POST /api/v1/workspace/companies/:id/onboardings`, `POST /api/v1/companies/:id/courses`.
- **ER con:** `company_knowledge_chunks`, `employee_onboardings`, `learning_courses`, `companies`.

#### `T20` — Nạp ví doanh nghiệp, Chạy Quảng cáo VIP & Báo cáo ROI
- **Tác nhân:** Chủ doanh nghiệp / Marketing (`ORG_ADS_MANAGE`, `ORG_BILLING_MANAGE`) · Web · API · Ranking Engine · MariaDB.
- **Activity:** Nạp ngân sách vào `company_wallets` (ghi `wallet_transactions`) → tạo chiến dịch đẩy tin tuyển dụng hoặc bài viết (`ad_campaigns`: đặt giá CPC, ngân sách ngày/tổng, lịch chạy, chế độ VIP) → khi người dùng xem/bấm (`campaigns/:id/click`), trừ ngân sách tự động & ghi nhận `ad_campaign_daily_stats` → hiển thị biểu đồ CTR, CPC, CPA, ROI trên `/workspace`.
- **Sequence (API thật):** `POST /api/v1/companies/:id/wallet/topup`, `POST /api/v1/companies/:id/campaigns`, `PATCH /api/v1/campaigns/:id/status`, `POST /api/v1/campaigns/:id/click`, `GET /api/v1/companies/:id/overview`.
- **ER con:** `company_wallets`, `wallet_transactions`, `ad_campaigns`, `ad_campaign_daily_stats`, `jobs`, `posts`.

---

### Nhóm F — Thanh toán, Kiểm duyệt & Quản trị Hệ thống

#### `T21` — Nâng cấp gói dịch vụ (B2C/B2B) & Thanh toán VietQR
- **Tác nhân:** Thành viên / Doanh nghiệp · Quản trị viên · Web · API · MariaDB.
- **Activity:** Xem bảng giá Cá nhân (`Pro Career`, `Elite AI+`) hoặc Tổ chức (`Growth`, `Enterprise Toàn diện`) và hạn mức đang dùng (`billing/me`) → chọn chu kỳ Tháng/Năm (-25%) & phương thức thanh toán (*Chuyển khoản VietQR* hoặc *Ví doanh nghiệp*) → tạo đơn (`billing_orders`, sinh mã đối chiếu `reference_code` + mã QR) → `[Thanh toán Ví]` trừ ví & kích hoạt ngay · `[VietQR]` chờ Admin xác nhận (`PATCH /admin/billing/orders/:id`) → kích hoạt `user_subscriptions` / nâng `plan_tier`.
- **Sequence (API thật):** `GET /api/v1/billing/plans`, `GET /api/v1/billing/me`, `POST /api/v1/billing/orders`, `PATCH /api/v1/admin/billing/orders/:id`.
- **ER con:** `subscription_plans`, `billing_orders`, `user_subscriptions`, `company_wallets`, `wallet_transactions`.

#### `T22` — Gửi báo cáo vi phạm, Kiểm duyệt & Bộ lọc an toàn 2 tầng
- **Tác nhân:** Thành viên · Quản trị viên (`MODERATION_REPORTS`, `SAFETY_FILTER`) · Web · API · MariaDB.
- **Activity:**
  1. Thành viên bấm *Báo cáo* trên bài viết/bình luận/hồ sơ/tin tuyển dụng → chọn 1 trong 7 danh mục + ghi chú (`POST /moderation/reports`) → kiểm tra quota 15 lượt/24h & chặn trùng `PENDING` (`HTTP 409`) → lưu `moderation_reports` (tự nâng mức độ ưu tiên lên `CRITICAL` nếu nhiều người cùng báo cáo; **không tự xóa bài** khi chưa có quyết định Admin).
  2. Admin mở hàng đợi kiểm duyệt → chọn 1 trong 4 xử lý (*Giữ & Khôi phục / Gỡ nội dung / Gỡ & Cảnh cáo / Gỡ & Khóa TK*) → đóng đồng bộ các báo cáo cùng đối tượng & gửi thông báo.
  3. Admin tinh chỉnh từ khóa/ngưỡng Bộ lọc 2 tầng (`PUT /admin/safety-config`) & chạy thử nghiệm trực tiếp (`POST /admin/safety-test`).
- **Sequence (API thật):** `POST /api/v1/moderation/reports`, `GET/PATCH /api/v1/moderation/reports/:id`, `GET/PUT /api/v1/admin/safety-config`, `POST /api/v1/admin/safety-test`, `PATCH /api/v1/moderation/recovery-requests/:id`.
- **ER con:** `moderation_reports`, `safety_filter_settings`, `content_safety_events`, `posts`, `comments`, `users`, `notifications`.

#### `T23` — Quản trị Thành viên, 2 loại tích & Phân quyền Admin RBAC
- **Tác nhân:** Quản trị viên (`USER_MANAGE`, `ROLE_GRANT`) · Web · API · MariaDB.
- **Activity:** Lọc danh sách thành viên → bấm **Xác minh / Bỏ xác minh** (bật/tắt độc lập *Tích Đã xác minh* cạnh địa chỉ) hoặc chọn chế độ **Tích tích cực** (*Tự động theo CV/PV* hay *Chỉ định thủ công* cạnh tên) → khóa/mở tài khoản → mở hộp thoại **Phân quyền RBAC** cấp/thu hồi chi tiết **10 quyền quản trị** (`admin_permissions`) → ghi nhận Audit Log.
- **Sequence (API thật):** `GET /api/v1/admin/users`, `PATCH /api/v1/admin/users/:id`, `PATCH /api/v1/admin/users/:id/profile-meta`, `PUT /api/v1/admin/users/:id/permissions`, `POST /api/v1/admin/star-tiers/sync`.
- **ER con:** `users`, `user_profiles`, `platform_settings`.

#### `T24` — Duyệt Doanh nghiệp / Quảng cáo, Cấu hình AI, Cache & Audit Log
- **Tác nhân:** Quản trị viên (`CONTENT_MANAGE`, `MONETIZATION`, `AI_CONFIG`, `AUDIT_VIEW`) · Web · API · Dịch vụ AI · MariaDB.
- **Activity:** Duyệt hồ sơ Doanh nghiệp mới & chiến dịch Quảng cáo (gắn ưu tiên **Ghim Top VIP / Manual Hot**) → cấu hình nhà cung cấp AI (chuyển đổi OpenAI `gpt-5.6-luna` / Google Gemini, chọn model chữ & giọng nói, bấm *Kiểm tra kết nối*) → giám sát tỷ lệ **AI Cache Hit** & xóa cache khi cần → tra cứu toàn bộ **Nhật ký kiểm toán (`Audit Log`)**.
- **Sequence (API thật):** `PATCH /api/v1/admin/companies/:id`, `PATCH /api/v1/admin/campaigns/:id`, `GET/PUT /api/v1/admin/ai-config`, `POST /api/v1/admin/ai-config/test`, `GET/POST /api/v1/admin/ai-cache`, `GET /api/v1/admin/audit`.
- **ER con:** `companies`, `ad_campaigns`, `platform_settings`, `ai_response_cache`, `ai_eval_logs`.
