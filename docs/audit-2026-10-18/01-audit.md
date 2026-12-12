# Audit chức năng và kỹ thuật

**Mốc mã nguồn:** `83bc120a7ddb5e56eda21f89ec8d7d13c460ce23`, ngày 18/10/2026. Các phát hiện dưới đây dựa trên mã nguồn và các kiểm chứng cục bộ ghi ở cuối tài liệu. “Có triển khai” không đồng nghĩa đã nghiệm thu luồng trên môi trường chạy đầy đủ.

## 1. Kiến trúc thực tế

- PHP MVC tự viết, PDO/MySQL, HTML render phía server, CSS và JavaScript thuần.
- Docker và `scripts/dev-php.ps1` chạy **`apps/php`**, document root là **`apps/php/public`**. Đây nên là bản chuẩn khi tiếp tục sửa hoặc chuyển đổi.
- Còn một bản PHP ở gốc repo. So sánh 98 cặp tệp trong `src/views/database/tests/bin/assets`: **95 giống từng byte**, 3 khác (`views/layout.php`, `tests/run.php`, `bin/generate-inventory.php`). Khác biệt layout/test chủ yếu liên quan vị trí `public/assets`; không phải bằng chứng mọi bản sao đã lệch nghiệp vụ, nhưng tạo rủi ro sửa nhầm cây mã.
- FastAPI cung cấp trích xuất CV và chấm điểm. Worker PHP lấy việc từ bảng MySQL `task_queue`; có lock, retry và thu hồi lease.
- Schema JSON có **35 model domain**, ngoài ra SQL runtime có session, queue, file metadata, token xác minh… Không nên hiểu 35 là tổng số bảng database.
- Inventory cũ có **125 API entry và 35 page pattern**. Đăng ký router hiện tại đếm được **140 route**; 124/125 API cũ match router, entry file wildcard còn lại được xử lý riêng trong `Application::handle`. Đây chỉ là kiểm tra route, chưa chứng minh response/permission parity.
- README nói mã Next.js/NestJS đã bị xóa; một số tài liệu cũ vẫn mô tả “preserved source”. Cần dùng commit và runtime thực tế làm chuẩn, không dùng mô tả kiến trúc cũ làm đặc tả đầy đủ.

## 2. Các chức năng hiện có

| Nhóm | Có triển khai trong mã | Điểm cần hoàn thiện hoặc kiểm chứng |
|---|---|---|
| Tài khoản | Đăng ký/đăng nhập, role candidate/recruiter/admin, access/refresh token, revoke session, CSRF, auth rate limit, OAuth | OAuth cần môi trường thật; xác minh email sai mô hình; quên mật khẩu mới tạo yêu cầu hỗ trợ |
| Hồ sơ ứng viên | Hồ sơ, kinh nghiệm, học vấn, kỹ năng, dự án, chứng chỉ, upload CV, onboarding, public profile, privacy | Cần kiểm tra dữ liệu trả ra nhất quán giữa profile/search/social |
| Việc làm nội bộ | Tạo/sửa tin, draft/active/closed, tìm kiếm/lọc, lưu tin, trang công ty, thành viên công ty | Tin hết hạn vẫn có thể xuất hiện trong listing; relevance thực chất là lượt xem |
| Ứng tuyển/ATS | Nộp CV, hàng đợi chấm điểm, xem kết quả, rút/nộp lại, đổi trạng thái, lịch phỏng vấn, offer, CSV export | Nộp lại không kiểm tra lại tin hết hạn/đóng; state machine còn rộng; chưa E2E cạnh tranh cập nhật |
| CV builder | CRUD bản CV, chọn chính, PDF qua Dompdf | Cần Composer và kiểm tra PDF tiếng Việt; không phải chỉ đổi PHP view thành JSX là xong |
| Việc làm ngoài | Crawl 4 nguồn, lọc/lưu, summary, chấm CV với tin ngoài | Parser HTML mong manh; summary là cắt văn bản; crawl rỗng tự đưa dữ liệu demo vào |
| Social | Feed, bài đăng, reaction, reply lồng nhau, follow, kết nối, report/moderation | Giữ phân quyền/visibility khi chuyển; chưa có lý do đưa vào đợt migration đầu |
| Nhắn tin/thông báo | Hội thoại, đọc, typing, presence, notification, job alerts | Polling nhiều; job alert hiện tạo notification trong app, chưa thấy pipeline gửi email ở worker |
| Recruiter analytics | Tổng tin theo trạng thái, tổng ứng tuyển, điểm trung bình | Chưa đủ funnel theo thời gian, time-to-hire, nguồn ứng viên hoặc hiệu quả tuyển dụng |
| Mục tiêu nghề nghiệp | Tạo/xóa, milestone, import/export | Lưu `localStorage` với key chung không theo user; nạp demo; lời khuyên AI là chuỗi mẫu |
| Gợi ý việc làm | Match skill và cộng điểm theo số ứng tuyển | Chưa phải semantic recommendation; việc phổ biến được cộng điểm dù chưa chắc phù hợp |

## 3. Các vấn đề ưu tiên

Mức **P0**: xử lý trước khi mở production với dữ liệu thật. **P1**: làm trong giai đoạn nền tảng và chuyển các luồng chính. **P2**: tối ưu sau khi đo baseline. Đây là ưu tiên kỹ thuật của audit, không phải kết luận đã có sự cố trên hệ thống đang chạy.

| ID | Mức | Phát hiện và ảnh hưởng | Hướng xử lý / tiêu chí hoàn thành |
|---|---|---|---|
| A01 | P0 | `auth/request-verification` trả token trực tiếp; `verify-email` dùng token đó đặt `isVerified=true`. Người đăng nhập không cần chứng minh sở hữu hộp thư. [Accounts.php:36](https://github.com/abuhmhai/CV-Screening/blob/83bc120a7ddb5e56eda21f89ec8d7d13c460ce23/apps/php/src/Controllers/Accounts.php#L36) | Gửi link bằng email tới địa chỉ cần xác minh; response chỉ acknowledge; hash token, TTL, dùng một lần, giới hạn gửi; test không thể tự verify qua token trả từ API |
| A02 | P0 | Search people trả user sau khi chỉ bỏ `passwordHash`, còn email và các trường user khác. Public profile lại chủ động bỏ email; đây là sự không nhất quán giữa các API. [Search.php:16](https://github.com/abuhmhai/CV-Screening/blob/83bc120a7ddb5e56eda21f89ec8d7d13c460ce23/apps/php/src/Services/Search.php#L16) | Public DTO theo allowlist; email/phone chỉ cho trường hợp được phép; kiểm tra search/post author/message payload, test truy cập chéo tài khoản |
| A03 | P0 | Compose mặc định publish MySQL và FastAPI trên host, có mật khẩu/secret demo mặc định; FastAPI chưa có auth dependency bảo vệ endpoint. Nếu triển khai cấu hình này trên host công khai, có nguy cơ truy cập/tốn tài nguyên ngoài dự kiến. [Compose](https://github.com/abuhmhai/CV-Screening/blob/83bc120a7ddb5e56eda21f89ec8d7d13c460ce23/docker-compose.yml), [AI main](https://github.com/abuhmhai/CV-Screening/blob/83bc120a7ddb5e56eda21f89ec8d7d13c460ce23/apps/ai-service/app/main.py) | Dùng cấu hình secret bắt buộc và mạng nội bộ; không publish DB/AI; xác thực service-to-service, quota, giới hạn body. `docker-compose.php.yml` đã an toàn hơn ở một số điểm, nên hợp nhất hướng dẫn |
| A04 | P0 | PHP bị ghim `~7.4.0`, Docker `php:7.4-apache`; nhánh này đã hết hỗ trợ theo [PHP](https://www.php.net/eol.php). Test còn từ chối PHP 8.x. | Nếu PHP còn phục vụ trong migration, nâng lên nhánh được hỗ trợ và chạy tương thích trước; cập nhật thư viện qua lockfile. Không coi lint 8.2 là đủ nghiệm thu |
| A05 | P0 có điều kiện | Khi chạy web từ gốc repo, router dev phục vụ trực tiếp tệp không phải PHP; `.htaccess` gốc chỉ chặn một số tên. Storage nằm trong APP_ROOT. Tùy web server, đường dẫn trực tiếp có thể đi ngoài kiểm tra `Storage::serve`. | Chỉ dùng document root `apps/php/public`; test HTTP từ chối `.git`, `.env`, SQL, storage trực tiếp. Chưa kiểm chứng khai thác qua HTTP trong lần audit này |
| A06 | P1 cao | Parser Python nhận `java` trong `javascript`, không có PHP/MySQL trong danh sách kỹ năng; tự điền kinh nghiệm/học vấn/ngôn ngữ chưa được CV chứng minh. Ca tái hiện bên dưới. [parsers.py](https://github.com/abuhmhai/CV-Screening/blob/83bc120a7ddb5e56eda21f89ec8d7d13c460ce23/apps/ai-service/app/services/parsers.py) | Chuẩn hóa taxonomy + word boundary + evidence span; dữ liệu thiếu = unknown; chưa dùng điểm để tự loại ứng viên |
| A07 | P1 cao | PHP gọi `/screen` là parser + weighted scorer. Endpoint Claude `/screening/cv` có mã nhưng không nằm trên luồng gọi này. Context `requiredSkills`, education… được dùng ở fallback PHP nhưng không gửi đầy đủ sang Python. [Screening.php:43](https://github.com/abuhmhai/CV-Screening/blob/83bc120a7ddb5e56eda21f89ec8d7d13c460ce23/apps/php/src/Services/Screening.php#L43) | Một contract chấm điểm chung, lưu engine/model/rubric/input version; benchmark online/offline; hiển thị chế độ heuristic và trạng thái thiếu bằng chứng |
| A08 | P1 | Listing/detail chỉ kiểm tra `ACTIVE`; nộp mới kiểm tra `expiresAt`, nhưng reapply không kiểm tra trạng thái/expiry tin. UI có thể mời ứng tuyển tin không còn nhận hồ sơ. [Recruitment.php:22](https://github.com/abuhmhai/CV-Screening/blob/83bc120a7ddb5e56eda21f89ec8d7d13c460ce23/apps/php/src/Controllers/Recruitment.php#L22), [reapply:32](https://github.com/abuhmhai/CV-Screening/blob/83bc120a7ddb5e56eda21f89ec8d7d13c460ce23/apps/php/src/Controllers/Recruitment.php#L32) | Dùng chung điều kiện còn nhận hồ sơ cho list/detail/apply/reapply/alerts/recommendation/sitemap; test ranh giới thời gian |
| A09 | P1 | Crawler không lấy full JD (`jd=null`), dùng keyword tìm kiếm làm skills, tự chèn demo nếu không crawl được; chưa thấy cơ chế đóng tin mất khỏi nguồn. [Crawler.php:17](https://github.com/abuhmhai/CV-Screening/blob/83bc120a7ddb5e56eda21f89ec8d7d13c460ce23/apps/php/src/Services/Crawler.php#L17) | Tách dữ liệu demo bằng cờ môi trường; source/provenance, lastSeenAt, stale status, dedup; chỉ chấm khi đủ JD; chỉ index trang có dữ liệu đáng tin |
| A10 | P1 | Chưa có canonical, OG, JobPosting JSON-LD, robots/sitemap ở runtime đã kiểm tra; description dùng chung. HTML PHP đã render server nên đổi React đơn thuần không chữa SEO. [layout.php:11](https://github.com/abuhmhai/CV-Screening/blob/83bc120a7ddb5e56eda21f89ec8d7d13c460ce23/apps/php/views/layout.php#L11) | Thực hiện kế hoạch SEO riêng; có thể bắt đầu ngay trên PHP |
| A11 | P1 | Forgot-password chỉ ghi `password_recovery_requests`; admin chỉ đánh dấu resolved. [Accounts.php:35](https://github.com/abuhmhai/CV-Screening/blob/83bc120a7ddb5e56eda21f89ec8d7d13c460ce23/apps/php/src/Controllers/Accounts.php#L35) | Flow reset email token dùng một lần, response không tiết lộ tài khoản tồn tại; revoke session sau reset; kiểm thử mail trên sandbox |
| A12 | P1 | Goals dùng key chung `cv_career_goals_data`; tài khoản khác cùng trình duyệt có thể thấy cùng mục tiêu. “AI advice” là mẫu. [goals-ui.js:4](https://github.com/abuhmhai/CV-Screening/blob/83bc120a7ddb5e56eda21f89ec8d7d13c460ce23/apps/php/public/assets/goals-ui.js#L4) | CRUD server theo user; chuyển dữ liệu cũ có bước xác nhận chủ sở hữu; dán nhãn demo; xóa/đồng bộ theo tài khoản |
| A13 | P1 | Controller nhiều nghiệp vụ trên một dòng; schema validation chủ yếu kiểu dữ liệu; state transition chưa là ma trận nghiệp vụ đầy đủ. Có kiểm tra khóa optimistic và terminal state, nhưng vẫn cho nhiều bước nhảy. [Recruitment.php:62](https://github.com/abuhmhai/CV-Screening/blob/83bc120a7ddb5e56eda21f89ec8d7d13c460ce23/apps/php/src/Controllers/Recruitment.php#L62) | Tách service/use case; định nghĩa transition matrix và audit actor; kiểm tra ngày, khoảng lương, enum, độ dài, field allowlist |
| A14 | P2 | N+1 lấy company, profile, skill, history, score trên danh sách; một số truy vấn people/posts/recommendation lấy toàn bộ rồi lọc/limit trong PHP. `LIKE '%q%'`; relevance dùng `views_count`. [Search.php](https://github.com/abuhmhai/CV-Screening/blob/83bc120a7ddb5e56eda21f89ec8d7d13c460ce23/apps/php/src/Services/Search.php), [Recruitment.php:60](https://github.com/abuhmhai/CV-Screening/blob/83bc120a7ddb5e56eda21f89ec8d7d13c460ce23/apps/php/src/Controllers/Recruitment.php#L60) | Batch/join/select DTO nhẹ; paginate SQL; EXPLAIN theo dữ liệu đại diện; index theo query; đo trước khi thêm search engine |
| A15 | P2 | Mọi trang nạp 4 CSS + 7 JS (~124,713 byte thô tổng cộng); entrypoint đặt `no-store` toàn cục. Notification poll 3s, chat 2s, presence 10s; cần đánh giá tải khi tăng user. [layout](https://github.com/abuhmhai/CV-Screening/blob/83bc120a7ddb5e56eda21f89ec8d7d13c460ce23/apps/php/views/layout.php), [app.js:141](https://github.com/abuhmhai/CV-Screening/blob/83bc120a7ddb5e56eda21f89ec8d7d13c460ce23/apps/php/public/assets/app.js#L141) | Tách JS theo route, cache public có kiểm soát; giữ private no-store; unread-count API, polling backoff hoặc SSE/WebSocket sau đo tải |

## 4. Bằng chứng AI đã chạy

Chạy trực tiếp `parse_cv`, `parse_jd`, `screen_candidate` từ mã gốc bằng Python 3.14; optional sentence-transformers không có nên semantic matching tắt. Không gọi API LLM hoặc gửi CV thật.

| CV đầu vào | JD | Kết quả thực tế | Vấn đề |
|---|---|---|---|
| `JavaScript developer` | `Java developer` | Nhận cả `java` và `javascript`; 87/100, grade A | Match sai; tự gán 1 năm dù không có số năm |
| `PHP MySQL 5 years experience` | `PHP MySQL 3 years experience` | Không nhận kỹ năng; yêu cầu rơi về `communication`; 25/100 | CV phù hợp bị chấm thấp vì taxonomy thiếu |
| `Python developer` | `Python developer` | 87/100, tự gán 1 năm | Điểm nhìn chính xác nhưng dữ liệu chứng minh rất ít |
| `University of Economics` | `Accountant` | Education = Bachelor, Computer Science, năm hiện tại | Tự tạo chuyên ngành/bằng cấp/năm thay vì unknown |

Các điểm số này chỉ minh họa lỗi với đầu vào tổng hợp, không đo accuracy trên tập CV thực tế.

## 5. Điểm tốt nên giữ

Prepared statements, kiểm tra ownership/company, CSRF, refresh token hash và rotate, giới hạn upload và kiểm tra MIME, file authorization, transaction, unique application, history, queue dùng `FOR UPDATE SKIP LOCKED`, retry/lease. Mã cũng có test cho visibility, luồng tuyển dụng, browser và parser. Khi viết lại cần giữ hành vi bảo vệ này bằng test; không chỉ so sánh màn hình.

## 6. Kiểm chứng và giới hạn

| Kiểm tra lần này | Kết quả |
|---|---|
| Clone và commit | Clone thành công, SHA như trên |
| PHP syntax | 78 file trong `apps/php` pass `C:/xampp/php/php.exe -l`, runtime 8.2.12 |
| JS syntax | 7 file trong `apps/php/public/assets` pass `node --check` |
| Python tests có sẵn | `test_scoring.py`, `test_parsers.py`, `test_file_cache.py`: **5 passed** |
| Suite PHP có sẵn | Dừng tại assertion yêu cầu PHP 7.4; không sửa test để biến fail thành pass |
| Full Python suite | Lần chạy đầu lỗi collection do cấu hình pytest kế thừa và thiếu `docx`; sau cô lập môi trường chạy subset nêu trên. Chưa kiểm chứng HTTP/extraction suite |
| Router inventory | Khởi tạo router bằng Database stub không kết nối DB; 140 registered routes, 124 entry legacy match + file route đặc biệt |
| Chưa chạy | MySQL integration, UI/browser, Docker deployment, SMTP, OAuth, crawler live, LLM thật, tải/hiệu năng, Search Console |

Lệnh tái chạy subset Python trong PowerShell (chọn `--basetemp` mới trong workspace vì pytest có thể dọn thư mục này):

```powershell
$env:PYTEST_DISABLE_PLUGIN_AUTOLOAD='1'
$env:PYTEST_ADDOPTS=''
python -m pytest --confcutdir=apps/ai-service --rootdir=apps/ai-service --basetemp=.audit-test-temp-new -o addopts='' -p no:cacheprovider apps/ai-service/tests/test_scoring.py apps/ai-service/tests/test_parsers.py apps/ai-service/tests/test_file_cache.py -q
```

Để nghiệm thu tiếp: dùng MySQL 8 đúng dự án và database test riêng, cài đúng dependency từ lockfile, chạy unit → HTTP → role/ownership → browser E2E. Không sử dụng số “147 HTTP checks” hoặc “161 screens” từ tài liệu cũ như kết quả audit hiện tại.
