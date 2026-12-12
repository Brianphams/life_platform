# Kế hoạch SEO cho TalentFlow

**Mục tiêu:** thu hút lượt tìm việc phù hợp và tăng hồ sơ ứng tuyển hoàn tất. Ưu tiên trang việc làm và công ty có dữ liệu thật. Chưa có domain production, Search Console hoặc dữ liệu từ khóa; đây là kế hoạch kỹ thuật/nội dung, chưa phải audit thứ hạng hoặc dự báo traffic.

PHP hiện đã render HTML phía server. SEO có thể cải thiện ngay trên PHP; lợi ích của Next.js nằm ở tổ chức nội dung, metadata, cache và phát triển giao diện, không phải bảo đảm thứ hạng khi đổi framework. [Next.js Metadata](https://nextjs.org/docs/app/getting-started/metadata-and-og-images)

## 1. Chính sách URL và index

| Loại trang | Chính sách đề xuất | Cách triển khai |
|---|---|---|
| `/` | Index | Nêu rõ sản phẩm, việc làm thật, CTA tìm việc/đăng tuyển, liên kết đến danh mục |
| `/jobs` | Index nếu có nội dung hữu ích | HTML server có danh sách và link crawl được, title/H1/description riêng |
| `/jobs/{id}` | Index nếu tin thật, công khai, còn nhận hồ sơ | Canonical tự trỏ, JobPosting đúng dữ liệu, nội dung đầy đủ, apply CTA |
| `/company/{id}` | Index với công ty có nội dung đủ chất lượng | Mô tả được xác minh, website, địa chỉ, tin đang tuyển; không index hàng loạt company rỗng |
| `/viec-lam/react`, `/viec-lam/ho-chi-minh` | URL mới theo danh sách biên tập | Chỉ mở khi có nguồn tin và nội dung đủ; không tạo mọi tổ hợp skill × địa điểm |
| `/cam-nang/{slug}`, `/mau-cv/{slug}` | URL mới cho nội dung nguyên bản | Có tác giả, ngày sửa, ví dụ chuyên môn, liên kết về nhóm việc/công cụ liên quan |
| `/search`, tổ hợp filter tùy ý | Noindex mặc định | Không đưa sitemap; chỉ promote bộ lọc có nhu cầu và đủ nội dung thành landing page |
| `/external-jobs` | Noindex giai đoạn đầu | Dữ liệu hiện có thể thiếu JD, stale hoặc demo; chỉ reconsider sau khi xử lý chất lượng và nguồn |
| `/u/{slug}` | Noindex mặc định; index khi user chủ động cho phép | `profileVisibility=PUBLIC` chưa đồng nghĩa đồng ý xuất hiện trên Google; thêm quyền index riêng |
| `/auth/*` | Noindex | Trang login/reset không phải landing SEO |
| `/applications`, `/ai-score/*`, `/profile`, `/messages`, `/feed`, `/settings/*`, `/recruiter/*`, `/admin/*`, goals | Private, noindex | Auth/authorization phía server, private no-store; không sitemap |
| CV/PDF riêng tư, file upload | Private, thêm X-Robots-Tag khi thích hợp | Quyền truy cập là lớp bảo vệ chính; không dùng robots thay auth |

`robots.txt` không phải cơ chế bảo mật và không thay thế `noindex`. Với trang public muốn noindex, phải cho crawler đọc được chỉ thị. Với dữ liệu private, vẫn giữ auth ngay cả khi crawler không thể đọc nội dung. [Google: noindex](https://developers.google.com/search/docs/crawling-indexing/block-indexing)

Giữ các URL hiện có trong đợt chuyển stack đầu. Nếu thêm slug, ví dụ `/jobs/{id}/{slug}`, cần chọn một canonical duy nhất, redirect 301 URL cũ/mismatch slug tới trang tương ứng và giữ ID ổn định. Slug giúp dễ đọc; không phải điều kiện bắt buộc cho SEO.

Pagination hợp lệ có URL crawl được và canonical tự trỏ; không dồn mọi trang 2/3 về trang 1. Tracking parameter bỏ khỏi canonical. Bộ lọc làm thay đổi nội dung cần chính sách riêng, không canonical tất cả về một trang gốc một cách máy móc. [Google: canonical](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls)

## 2. JobPosting và vòng đời tin

Chỉ thêm `JobPosting` trên trang chi tiết một công việc có thông tin tuyển dụng thực và còn nhận ứng tuyển. Nội dung schema phải khớp phần người đọc thấy. Các trường cốt lõi gồm title, description, datePosted, hiringOrganization, location hoặc quy định remote; validThrough phản ánh hạn khi có. Lương chỉ khai báo khi có dữ liệu thật và đơn vị rõ ràng. Không đặt JobPosting trên trang danh sách, không bịa lương/địa điểm, không gắn cho dữ liệu demo.

Khi hết hạn: vô hiệu hóa apply, cập nhật cache/sitemap; bỏ schema hoặc cập nhật hết hạn, hoặc trả 404/410 nếu xóa trang. Có thể giữ trang “đã hết hạn” với gợi ý liên quan nếu còn giá trị. Indexing API dùng cho URL việc làm đủ điều kiện để thông báo cập nhật/xóa, không dùng như API index mọi nội dung. Kiểm tra Rich Results Test và URL Inspection; schema không bảo đảm được hiển thị rich result. [Google: JobPosting](https://developers.google.com/search/docs/appearance/structured-data/job-posting)

Mapping dữ liệu cần thống nhất trước:

| Dữ liệu hiện có | Trường/việc cần làm |
|---|---|
| `jobs.title`, `description` | Title công việc thực, nội dung đã sanitize; không nhồi từ khóa |
| `publishedAt` | `datePosted`; khi publish DRAFT → ACTIVE phải có ngày hợp lệ |
| `expiresAt`, `status` | Predicate thống nhất `acceptingApplications`; dùng cả API, UI, schema, sitemap |
| `companyId`, company name/website | hiringOrganization; xác thực quan hệ với nhà tuyển dụng |
| `location`, `isRemote` | Tách address có cấu trúc và phạm vi tuyển remote; boolean remote chưa đủ mô tả mọi trường hợp |
| `minSalary`, `maxSalary` | Kiểm tra currency và kỳ lương, không tự suy đoán theo chuỗi hiển thị |
| `jobType` | Map enum sang employmentType bằng bảng mapping có test |

## 3. Công việc kỹ thuật theo đợt

**Tuần 1 — Baseline và sửa nền tảng**

- Xác định domain canonical, HTTPS, biến môi trường theo staging/production; staging có auth/noindex và tuyệt đối không lẫn sitemap production.
- Crawl mẫu URL public, filter, pagination, expired, private, missing. Ghi HTTP status, title, canonical, robots, schema, link, HTML có nội dung khi tắt JS.
- Sửa tin hết hạn/demo; template title kiểu “Tuyển {vị trí} tại {công ty} — {địa điểm} | TalentFlow”; mô tả dựa trên tin thật.
- Sitemap chỉ chứa URL canonical, indexable, trả 200; lastmod theo thay đổi nội dung thực. Có thể tách jobs/companies/content theo kích thước.
- Tạo robots, metadata riêng, OG; kiểm thử không lọt email/CV/private URL vào sitemap hoặc cache.

**Tuần 2–3 — Trang việc làm và hiệu năng**

- Job detail, company page, breadcrumb và link nội bộ; xử lý 404/410 đúng status, không trả trang lỗi HTTP 200.
- Áp dụng vòng đời JobPosting ở trên; kiểm tra vài URL trước rollout rộng.
- Bỏ side effect tăng `views_count` trên mỗi GET dữ liệu khỏi luồng phục vụ SEO. Ghi analytics riêng, không đếm crawler/prefetch như lượt người xem.
- Chia CSS/JS theo route; chỉ hydrate bộ lọc, lưu việc, apply tương tác; dùng HTML server cho nội dung chính.
- Cache public theo route/tag và invalidate khi tin thay đổi; loại cookie/CSRF/user-specific UI khỏi phần public cache. Private/API hồ sơ tiếp tục no-store.
- Ảnh đặt kích thước cố định, tối ưu định dạng; tải font/ảnh chính hợp lý. Đo mobile lab và field; chưa có baseline nên không gán điểm Lighthouse hiện tại.

Mục tiêu chất lượng field ở percentile 75: **LCP ≤ 2,5 giây, INP ≤ 200 ms, CLS ≤ 0,1**. Đây là ngưỡng mục tiêu, không phải kết quả đo repo. [Web Vitals](https://web.dev/articles/vitals)

**Tuần 3–6 — Nội dung và conversion**

- Giả thuyết ban đầu: tập trung việc làm IT và CV theo vị trí vì dữ liệu/kỹ năng hiện thiên về kỹ thuật. Xác nhận với định hướng sản phẩm trước khi mở rộng đa ngành.
- Khảo sát keyword thực tế từ Search Console và công cụ nghiên cứu; ưu tiên intent tìm việc, CV theo nghề, chuẩn bị phỏng vấn. Chưa có volume nên không gán số tìm kiếm.
- Thí điểm 5–10 trang có biên tập: việc React/PHP/Python, việc theo địa điểm phù hợp nguồn cung, mẫu CV developer, hướng dẫn sửa CV với ví dụ có căn cứ.
- Mỗi bài dẫn tới việc liên quan hoặc công cụ phù hợp. AI hỗ trợ draft/outline, người biên tập kiểm chứng; không sinh hàng nghìn trang rỗng từ tổ hợp từ khóa.
- Đo luồng landing → xem tin → bắt đầu apply → hoàn tất. CTA CV builder có trang giới thiệu public riêng nếu phần editor yêu cầu đăng nhập.

**Tuần 6–12 — Đánh giá và mở rộng có chọn lọc**

- Theo dõi lỗi schema/index và canonical; xem query/page có impression nhưng CTR/conversion thấp.
- Chỉ mở thêm nhóm nội dung khi có nhu cầu, nguồn tin và khả năng duy trì cập nhật.
- Cải thiện backlink bằng nội dung hữu ích, đối tác tuyển dụng và trang công ty thật; không mua liên kết hàng loạt.

## 4. Đo lường và điều kiện nghiệm thu

| Chỉ số | Cách theo dõi |
|---|---|
| URL đủ điều kiện index | Crawl + sitemap, không có trang private/demo/expired không xử lý |
| Chất lượng schema | Không có lỗi bắt buộc trên mẫu đại diện, khớp nội dung, hết hạn được cập nhật |
| Organic impressions/clicks/CTR | Search Console theo nhóm jobs/company/content; so baseline theo tuần và mùa vụ |
| Conversion | `job_view`, `apply_start`, `apply_success`, `cv_upload_success`; deduplicate; không gửi nội dung CV/email vào analytics |
| Chất lượng tuyển dụng | Hồ sơ đủ điều kiện, tỷ lệ recruiter xem/phỏng vấn; tránh tối ưu chỉ theo traffic |
| Hiệu năng | Field CWV nếu đủ traffic; lab cho regression. API p95 và DB query count là metric nội bộ, tách khỏi thứ hạng SEO |

Sau migration: so danh sách URL cũ/mới, redirects một bước, canonical/robots/schema, log 404/5xx, sitemap, khả năng nộp hồ sơ. Theo dõi hằng ngày tuần đầu và hằng tuần 4–6 tuần tiếp theo. Không cam kết số tăng traffic khi chưa có dữ liệu nền.
