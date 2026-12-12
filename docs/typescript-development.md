# Phát triển TalentFlow

Ứng dụng web chạy trên Next.js/React, API nghiệp vụ trên NestJS/TypeScript, dữ liệu trên MySQL và xử lý hồ sơ bằng dịch vụ AI Python. `apps/web/app/[...legacy]/route.ts` chỉ cho phép API công khai/nội bộ đã liệt kê; các URL công việc cũ được chuyển hướng trực tiếp sang trang React. Không cấu hình backend PHP.

## Thiết lập

```powershell
npm.cmd ci
if (-not (Test-Path apps/api/.env)) { Copy-Item apps/api/.env.example apps/api/.env }
if (-not (Test-Path apps/web/.env.local)) { Copy-Item apps/web/.env.example apps/web/.env.local }
```

Đặt `DATABASE_URL`, `AUTH_SECRET` ngẫu nhiên tối thiểu 32 ký tự, `STORAGE_ROOT` tuyệt đối nằm ngoài web root, và URL AI service trong `apps/api/.env`. Web dùng `PUBLIC_API_ORIGIN` trỏ tới API TypeScript. Không đưa secret vào Git.

Schema ban đầu gồm `database/001_domain.sql`–`003_auth_limits.sql`. Hai migration TypeScript `004_typescript_identity.sql` và `005_career_goals.sql` là additive nhưng không idempotent; chỉ áp dụng đúng một lần cho đúng database sau khi đã xác nhận backup. Compose áp các tệp SQL khi tạo volume MySQL mới lần đầu.

## Chạy local

Chạy API, web, worker và FastAPI riêng:

```powershell
npm.cmd run dev:api
npm.cmd run dev:web
npm.cmd run worker -w @talentflow/api
python -m uvicorn app.main:app --reload --port 8000 # từ apps/ai-service
```

Hoặc đặt secret trong `.env` theo `.env.docker.example` rồi chạy `docker compose up --build`. MySQL chỉ bind loopback; AI service chỉ được truy cập trong mạng Compose. Không dùng mật khẩu demo.

## Kiểm tra

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run test:web
python -m pytest apps/ai-service/tests -q
```

`npm test` kiểm tra hợp đồng và API HTTP; `test:web` build production rồi kiểm tra route, SEO, forwarding và bố cục ở 1365, 390 và 360 px. Integration MySQL tạo database tên ngẫu nhiên và chạy migrations; chỉ chạy khi `IDENTITY_TEST_SERVER` trỏ tới server dùng riêng cho test. Biến này chưa được cấu hình ở workspace hiện tại nên integration chưa được thực thi.

## SEO và dữ liệu

- `SEO_INDEXABLE=false` theo mặc định. Chỉ bật sau khi `SITE_URL` là HTTPS public và trang đã sẵn sàng xuất bản.
- Sitemap loại tin nháp/hết hạn; URL tìm kiếm và tài khoản không index.
- Structured data `JobPosting` chỉ hiển thị khi có dữ liệu chính xác.
- CV lưu ngoài public web root; endpoint tải tệp kiểm tra chủ sở hữu hoặc quyền công ty.
- AI phân tích hỗ trợ người dùng, không tự động loại ứng viên. Worker retry hữu hạn và ghi trạng thái tác vụ.

Trạng thái tính năng và các điều kiện cutover còn lại được theo dõi trong [SDD 002 checklist](../specs/002-full-typescript/tasks.md).
