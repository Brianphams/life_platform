# Đề xuất kiến trúc, chuyển đổi PHP và ứng dụng AI

## 1. Quyết định đề xuất

Chọn **Next.js App Router + React + TypeScript** cho web, **NestJS + TypeScript** cho API nghiệp vụ, **MySQL** hiện tại cho dữ liệu; giữ **Python FastAPI** cho parsing/scoring. NestJS tổ chức theo module trong một backend, chưa tách nhiều microservice.

Lý do: sản phẩm đã có nhiều domain, phân quyền theo công ty, background worker, nhắn tin và file riêng tư. API riêng giúp giữ contract khi thay frontend và phù hợp mở rộng ứng dụng khác sau này. Next.js hỗ trợ tách phần render server với phần tương tác client; NestJS hỗ trợ cấu trúc module cho backend TypeScript. Đây là quyết định thiết kế dựa trên phạm vi repo. [Next.js server/client](https://nextjs.org/docs/app/getting-started/server-and-client-components), [NestJS](https://docs.nestjs.com/)

| Phương án | Phù hợp | Đánh đổi | Kết luận |
|---|---|---|---|
| Next.js + NestJS + MySQL + FastAPI | Giữ đầy đủ ATS/social/messaging, API có vòng đời riêng | Hai Node process và Python cần vận hành | **Khuyến nghị cho phạm vi đầy đủ** |
| Next.js full-stack + worker + MySQL + FastAPI | Một dev, ưu tiên jobs/CV/apply, muốn ít deployable hơn | Phải giữ domain layer riêng, không dồn nghiệp vụ vào page/server action | Phương án rút gọn tốt nếu hoãn social/messaging |
| React Vite SPA + Node API | Dashboard nội bộ | Public SEO cần SSR/prerender bổ sung; thêm một lớp triển khai | Không chọn làm toàn bộ website public trong bài toán này |
| Next.js + PHP API tạm thời | Chuyển frontend/SEO sớm | PHP còn phải được bảo trì/nâng runtime | **Bước trung gian** trong kế hoạch đề xuất |
| Viết lại cả AI bằng Node | Bắt buộc bỏ Python | Thêm rủi ro thay parser/score cùng lúc, phải benchmark lại | Chỉ làm khi có yêu cầu vận hành rõ ràng |

Không đổi sang PostgreSQL chỉ vì chuyển TypeScript. Không khôi phục nguyên xi stack cũ chỉ vì từng có Next/Nest. Có thể khảo sát git history để tái sử dụng component/contract hữu ích, nhưng phải audit dependency và so hành vi hiện tại trước.

Phiên bản cụ thể của Node/Next/React/Nest/ORM sẽ chọn nhánh còn hỗ trợ tại ngày triển khai, cập nhật security patch và khóa lockfile. Không ghim một phiên bản suy đoán trong bản đề xuất này.

## 2. Kiến trúc đích và ranh giới trách nhiệm

```mermaid
flowchart LR
    U[Trình duyệt] --> W[Next.js: trang public và app]
    U --> G[Cùng domain: /api/v1]
    W --> G
    G --> A[NestJS API theo module]
    A --> D[(MySQL)]
    A --> F[Kho file riêng tư]
    A --> Q[(Queue / outbox)]
    Q --> K[Node worker]
    K --> P[FastAPI: extract / score]
    K --> D
    K --> M[Email provider]
```

Trong migration, gateway route từng nhóm `/api/v1` tới PHP hoặc NestJS; mỗi domain có **một backend được quyền ghi tại một thời điểm**. Các trang public mới có thể đọc API PHP trước. Không cho browser gọi trực tiếp AI service.

Đề xuất cấu trúc monorepo:

```text
apps/web          Next.js public pages + authenticated app
apps/api          NestJS modular monolith
apps/worker       Node worker cho queue, mail, crawl
apps/ai-service   FastAPI hiện có, sửa contract và parser
apps/php          Legacy trong thời gian chuyển
packages/contracts  OpenAPI/generated TypeScript clients
packages/domain     Shared policy/rubric khi phù hợp, không chứa secret
packages/ui         Component dùng lại
packages/db         Schema/migrations và repository layer
```

Module API: Identity, Profile, Companies, Jobs, Applications, CV/Documents, Screening, Notifications, Messaging, Social, Moderation. Tách controller, validation/DTO, service/use case, persistence; kiểm tra quyền ở service boundary. Dùng DTO allowlist theo người xem, không serialize entity database trực tiếp.

Public pages render server; filter/bookmark/apply là component tương tác. Khu vực đăng nhập dùng query cache theo user/tenant và xóa cache khi logout/chuyển tài khoản. Query cache phía client không thay thế authorization phía server. Ưu tiên giữ design tokens/CSS có ích; không cần redesign toàn bộ cùng đợt migration.

## 3. Dữ liệu, session và tương thích

**Database:** khảo sát schema SQL thật và JSON mapping, chọn một ORM như Prisma sau proof-of-concept với MySQL hiện tại. Introspect/baseline database trên bản sao; không dùng lệnh reset hay push phá schema production. Giữ UUID, khóa ngoại, timezone UTC, độ chính xác Decimal, BigInt/string và enum/API casing. Chọn một nơi sở hữu migration schema.

Thay đổi theo expand → migrate/backfill → switch → contract. Cột mới ban đầu nullable/compatible với PHP; backfill có checkpoint, báo cáo row count/orphan/checksum cho tập phù hợp. Chỉ xóa cột cũ sau rollback window và backup restore đã kiểm chứng. Chưa có dữ liệu production nên chưa thể kết luận thời gian backfill.

**Auth:** giữ contract `/api/v1`, cookie name/path/SameSite và refresh flow trong giai đoạn coexist. Quyết định shared session verifier hay re-login có kế hoạch; không tạo hai cơ chế auth độc lập trên cùng cookie. Nếu giữ JWT hiện tại, kiểm tra alg, expiry, purpose, session revoked, user deleted; secret chỉ phía server. CSRF cho cookie-based mutation phải giữ cả khi frontend dùng server action/BFF.

Mật khẩu hiện hash bằng PHP bcrypt; kiểm tra fixture có prefix `$2y$` với thư viện Node đã chọn, không giả định mọi thư viện tương thích. Nếu cần adapter thì chỉ xử lý định dạng đã xác minh; sau login thành công có thể rehash. Không reset mật khẩu hàng loạt để đơn giản hóa migration. Refresh-token rotation đồng thời, logout và token cũ phải có test.

**Queue:** giai đoạn đầu có thể để PHP worker xử lý bảng MySQL hiện tại. Khi chuyển Node worker, drain/route rõ job kind; chỉ một worker implementation nhận cùng loại việc trong cutover. Tạo idempotency key theo application + CV revision + JD/rubric revision; lưu trạng thái run. Transactional outbox tránh đã tạo application nhưng mất task. Nếu chuyển BullMQ/Redis sau này, DB vẫn là nơi lưu kết quả/trạng thái nghiệp vụ, không dual-enqueue thiếu dedup.

**File/PDF:** giữ URL cũ qua adapter; kiểm tra quyền trước signed URL ngắn hạn hoặc stream. Backup cả file lẫn metadata. Public avatar cache khác CV private. PDF mới có thể render HTML bằng worker trình duyệt hoặc thư viện Node phù hợp; giữ Dompdf tạm thời cho tới khi so sánh font tiếng Việt, ngắt trang, link và kích thước file đạt yêu cầu.

**Mục tiêu localStorage:** thêm bảng goals/milestones theo user. Import dữ liệu cũ bằng lựa chọn rõ ràng của người đang đăng nhập, vì key cũ không chứng minh chủ sở hữu. Không tự gán dữ liệu shared browser cho tài khoản đầu tiên đăng nhập.

## 4. Ma trận chuyển đổi theo nhóm

| Nhóm PHP | Đích | Tiêu chí parity bắt buộc |
|---|---|---|
| `Pages`, layout, jobs/company views | Next.js public routes | Nội dung server, trạng thái HTTP, URL, metadata, không lộ private payload |
| `Accounts`, `Auth` | Identity/Profile modules | Login/refresh/logout/reset, role, CSRF, session revoked, public/private DTO |
| `Recruitment` | Companies/Jobs/Applications | Apply một lần dù request trùng; expiry/reapply; transition; offer; tenant isolation |
| `Storage`, CV builder | Documents module + file/PDF worker | Upload hỏng/quá cỡ; quyền đọc chéo; CV tiếng Việt; URL cũ hoạt động |
| `Worker`, `Screening` | Node worker + FastAPI contract | Retry/idempotency; fail/unknown rõ; không ghi đè quyết định HR bằng kết quả cũ |
| `Social`, `Visibility` | Social module | Public/private/blocked/deleted; reply/reaction/follow; pagination không lặp |
| `Messaging` | Messaging module | Participant authorization, cursor/read/typing; reconnect và không mất tin |
| `Tools`, `Crawler`, `Search` | Search/Integrations/Moderation | Không demo lẫn thật; no stale job; quyền admin; public DTO; pagination |

## 5. Roadmap triển khai và ước lượng

Ước lượng dưới đây là effort lập kế hoạch, giả định **1 dev full-stack có kinh nghiệm, 5 ngày/tuần**, có staging và hỗ trợ kiểm thử nghiệp vụ. Không phải cam kết thời gian. Không bao gồm chờ duyệt provider, làm lại thương hiệu/UI toàn bộ, nhập dữ liệu lớn hoặc thay đổi tính năng. Khối social/chat được giữ sau luồng tuyển dụng cốt lõi.

| Giai đoạn | Effort | Công việc | Điều kiện ra khỏi giai đoạn |
|---|---:|---|---|
| 0. Baseline và sửa rủi ro | 5–8 ngày | Chốt `apps/php`, dựng DB test, contract fixtures; A01–A09 quan trọng; runtime PHP được hỗ trợ nếu còn phục vụ | Test auth/privacy/upload/AI sai lệch đã có baseline; backup restore thử; tài liệu runtime thống nhất |
| 1. Nền tảng TS | 4–6 ngày | Monorepo, CI, API client, logging/request ID, cấu hình secret, proxy, DB baseline, staging | Build/typecheck/lint; health/readiness; migration trên DB clone; request đi đúng backend |
| 2. Public web và SEO | 6–9 ngày | Home/jobs/detail/company, metadata/schema/sitemap/robots, 404/expiry/cache | Public HTML không cần JS; URL/SEO test; không lộ dữ liệu; mobile smoke pass |
| 3. Identity/Profile/CV | 8–12 ngày | Auth/session migration, profile CRUD, upload, CV builder/PDF, quyền riêng tư | Cookie/CSRF/IDOR tests; reset email; PDF tiếng Việt; session cutover chứng minh được |
| 4. ATS/worker/AI | 10–15 ngày | Company/job/apply/pipeline/offer, queue/outbox, versioned scoring, analytics cơ bản | E2E candidate→HR→offer; duplicate/concurrency/retry; kết quả AI có nguồn và version |
| 5. Social/chat/goals/moderation | 8–12 ngày | Chuyển các module còn lại, goals theo tài khoản, realtime nếu cần | Visibility/participant tests, không mất tin, cursor stable, admin access |
| 6. Cutover và quan sát | 5–8 ngày | Đối soát dữ liệu, URL crawl, tải, rollout theo nhóm, rollback drill | SLO đạt mục tiêu, không còn module ghi PHP, queue cũ drain, rollback được thử |

Tổng khoảng **46–70 ngày công (~9–14 tuần)** trước dự phòng. Nếu thêm 20% dự phòng kỹ thuật thì khoảng **11–17 tuần**. Có thể phát hành phần public/SEO sau giai đoạn 2; không cần đợi full rewrite. Nếu chỉ làm MVP jobs/CV/apply và hoãn social/chat, cần lập lại estimate theo phạm vi rút gọn.

## 6. Test, phát hành và rollback

- Contract test lấy từ hành vi hiện tại và các sửa lỗi đã thống nhất: status code, field shape, nullability, pagination, error envelope. Không giữ nguyên lỗi chỉ vì muốn parity.
- Test quan trọng: A không đọc CV/B của B; recruiter công ty X không sửa job/offer công ty Y; profile private không lọt search/cache; user đã logout không dùng lại session; duplicate submit chỉ tạo một application/task.
- Nghiệp vụ: đóng/hết hạn đúng lúc apply/reapply; withdraw trong lúc worker chạy; rescreen không ghi đè run mới hoặc quyết định HR; offer đã hết hạn/đã phản hồi không nhận lại.
- AI fixtures: Java/JavaScript, C/C++/C#, Go/Google, PHP/MySQL, tiếng Việt có/không dấu, CV scan/không text, thiếu năm kinh nghiệm, nhiều công việc trùng thời gian; test văn bản chèn lệnh không thay rubric.
- E2E: anonymous → tìm việc → đăng ký → upload → apply → HR review → interview → offer; thêm social/chat khi chuyển các module đó. Lighthouse/axe hỗ trợ regression, không thay kiểm tra bằng mắt và dữ liệu field.
- Hiệu năng: lấy baseline trên staging có dữ liệu đại diện, theo API p95/error rate/query count/queue lag; đặt budget sau baseline. Mục tiêu ban đầu có thể là API đọc thông thường p95 <500ms, tách thời gian AI, nhưng phải thống nhất quy mô tải trước nghiệm thu.

Cutover dùng feature flag/proxy theo module. Shadow read có thể so phản hồi sau khi loại trường nhạy cảm/không ổn định; tránh gọi shadow các GET có side effect như tăng lượt xem. Mutation chỉ vào một backend. Không dual-write không kiểm soát.

Rollback frontend bằng route flag; rollback API về PHP chỉ khi schema và dữ liệu mới còn tương thích. Worker cần pause/drain/đối soát task trước chuyển về. Nếu dữ liệu mới không đọc được bởi PHP, ưu tiên forward fix hoặc kế hoạch chuyển đổi đã diễn tập; restore backup có nguy cơ mất các ghi mới nên không coi là nút rollback tức thì. Giữ PHP trong một cửa sổ theo dõi đã thống nhất, chỉ gỡ sau khi không còn route/worker phụ thuộc.

## 7. AI nên đầu tư vào đâu

Ưu tiên đầu tiên là sửa parser/scoring đã có. Hiện `/screen` dùng rule-based scorer có semantic tùy chọn; endpoint LLM tồn tại riêng. Thêm một chatbot không giải quyết sai lệch điểm hiện tại.

| Tính năng | Thứ tự | Thiết kế và kiểm chứng |
|---|---|---|
| Trích xuất CV có bằng chứng | A | PDF/DOCX → text → JSON schema; mỗi skill/experience/education có đoạn nguồn và trang nếu parser hỗ trợ; thiếu dữ liệu để null; cho người dùng sửa |
| Giải thích CV–JD | A | Rubric cấu hình theo vị trí; phân biệt “chưa tìm thấy bằng chứng” và “không có kỹ năng”; score tính từ dữ liệu đã kiểm tra, LLM hỗ trợ giải thích |
| Hỗ trợ cải thiện CV | B | Đề xuất diễn đạt và thiếu thông tin cần hỏi; không tự thêm thành tích/chứng chỉ; người dùng duyệt trước ghi vào CV |
| Search bằng ngôn ngữ tự nhiên | B | Chuyển truy vấn thành filter có schema, hiển thị filter để sửa; hybrid keyword/semantic sau khi baseline SQL không đủ |
| Gợi ý câu hỏi phỏng vấn | B | Dựa trên gap/evidence liên quan công việc, người tuyển dụng duyệt; không tự ra quyết định tuyển/loại |
| Gợi ý việc và lộ trình | C | Dùng mục tiêu người dùng + skill gap thật; đánh giá relevance, tránh cộng điểm popularity lấn át phù hợp |
| Hỗ trợ nội dung SEO | C | Draft mô tả/outline có biên tập; không bịa việc/lương/công ty hoặc tự publish hàng loạt |

Pipeline đề xuất: upload được kiểm tra → extract/OCR khi cần → xác nhận text → normalize → đánh giá theo rubric → kiểm tra output schema/evidence → lưu run → người dùng/HR xem. OCR là hạng mục bổ sung, chưa xác nhận có trong pipeline hiện tại.

Mỗi run lưu `engine`, `modelVersion`, `promptVersion`, `rubricVersion`, input hash, CV/JD revision, timestamp, duration/cost, warning và evidence. Cache key phải bao gồm các version ảnh hưởng kết quả; cache hiện tại chỉ hash CV/JD/job ID nên có thể giữ kết quả cũ sau đổi scorer.

CV/JD là dữ liệu không đáng tin: không cho nội dung chúng điều khiển system prompt, gọi công cụ hoặc bỏ qua rubric; structured output vẫn cần validate. Chỉ gửi trường cần thiết cho model, loại PII không phục vụ đánh giá, kiểm tra điều kiện lưu trữ của provider, cấu hình retention/xóa và quyền đọc log. Không log raw CV theo mặc định. Đây là thiết kế bảo vệ dữ liệu sản phẩm, chưa phải đánh giá pháp lý.

Đánh giá bằng tập CV–JD được phép sử dụng, ẩn danh phù hợp, có nhãn của reviewer; bao phủ ngành/ngôn ngữ/định dạng. Đo precision/recall trích xuất, tỷ lệ field không có evidence, mức đồng thuận với reviewer, lỗi false-negative, độ ổn định online/fallback, p95 latency và chi phí/CV. Có thể bắt đầu bằng vài trăm cặp nếu có dữ liệu hợp lệ; chưa có dataset nên không công bố accuracy hoặc hứa AI tốt hơn.

Giữ quyết định tuyển dụng ở con người; chỉ dùng tiêu chí liên quan công việc, không suy luận tuổi/giới/tình trạng gia đình từ CV để chấm điểm. Khi text thiếu hoặc model lỗi, đưa sang kiểm tra thủ công thay vì tạo điểm có vẻ chắc chắn.

**Các thông tin cần chốt ở đầu triển khai:** domain/hosting hiện có, quy mô job/CV/user, nhà cung cấp email/OAuth, có bắt buộc bỏ Python hay không, tính năng social/chat có cần launch cùng ATS, ngân sách AI, dữ liệu và quyền sử dụng bộ đánh giá. Các thông tin này không cản trở bản đề xuất hiện tại nhưng quyết định cấu hình và estimate cuối cùng.
