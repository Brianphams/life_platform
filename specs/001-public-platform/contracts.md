# Public read contract v1

Prefix mới: `/api/public/v1`. Mọi endpoint là GET, `Cache-Control: no-store`. Không thay thế `/api/v1` legacy. Không yêu cầu cookie; cookie không thay đổi dữ liệu trả về.

| Endpoint | Input | Output |
|---|---|---|
| `/jobs` | `q` ≤120 ký tự, `location` ≤100, `companyId` ≤36, `page` 1–100000, `limit` 1–100 | `Page<Job>` chỉ tin còn nhận hồ sơ |
| `/jobs/{uuid}` | UUID | `Job`; ACTIVE hết hạn có `acceptingApplications=false`; draft/closed/không tồn tại 404 |
| `/companies` | `page`, `limit` | `Page<Company>` có giới thiệu ≥20 ký tự; phục vụ sitemap |
| `/companies/{uuid}` | UUID | `Company` hoặc 404 |
| `/health` | Không | Liveness; không phụ thuộc DB |
| `/health/ready` | Không | 200 khi `SELECT 1` thành công, 503 khi thiếu/lỗi DB |

`Page<T> = {items:T[], pagination:{page,pageSize,total,totalPages}}`. `totalPages=0` khi không có kết quả. Default page=1, limit=20. Thứ tự jobs: publishedAt DESC, id DESC. Keyword/location là substring, wildcard người dùng được escape. Query key không hỗ trợ bị bỏ qua, không chuyển tiếp vào SQL.

`Company`: id, name, description, industry, address, website. `Job`: id, title, description, company, location, jobType, level, isRemote, minSalary, maxSalary, salaryCurrency, requiredSkills, publishedAt, expiresAt, acceptingApplications. Field mapping và type chính xác ở `packages/contracts/src/index.ts`.

Description là text thuần. Date ISO UTC hoặc null; amount number hoặc null; skills array string. Không có createdBy, viewsCount, member, posts, application, email, password hoặc CV trong contract public.

Query không hợp lệ: 400. Resource không công khai: 404. Lỗi repository: 503 với message chung, không lộ connection string. Không tự chuyển DB lỗi thành danh sách rỗng.

Đợt này chỉ tạo read model mới; chưa tuyên bố response parity với mọi API cũ. Hợp đồng mutation/auth sẽ được đặc tả riêng trước khi chuyển ownership.
