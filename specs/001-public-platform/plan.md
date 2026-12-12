# Plan 001

## Kiến trúc

Npm workspaces: `apps/web`, `apps/api`, `packages/contracts`. NestJS cung cấp namespace mới `/api/public/v1` để không thay response của 125 API legacy. Dùng mysql2 prepared query và explicit read repository, chưa đổi schema/ORM. `PUBLIC_API_ORIGIN` chỉ server biết. Next route-handler proxy allowlist legacy sang `LEGACY_ORIGIN`; không chuyển cookie người dùng vào public fetch.

Next render dynamic/no-store ở đợt đầu để tin hết hạn không bị stale; tối ưu cache là đợt sau có invalidation spec. Layout dùng thương hiệu TalentFlow, giữ cấu trúc tìm việc/công ty của ứng dụng hiện tại, tập trung accessibility và trạng thái thật.

Public API có interfaces chung trong contracts; không tự suy luận trust từ kiểu TypeScript: query validate ở API, data mapper kiểm tra field/timestamp. Description được chuyển sang text thuần trước render và schema; không inject HTML từ database.

## SEO

Index mặc định tắt. Canonical dùng origin cấu hình, không lấy Host header. Sitemap gọi API list theo page đến hết, tối đa 49.000 URL (dư chỗ metadata); vượt giới hạn trả lỗi yêu cầu sitemap index. Kiểm tra expiry lại khi thêm từng URL. Phân trang hiện là offset; inventory thay đổi đồng thời chưa có snapshot transaction, cần cursor/snapshot khi quy mô tăng. JobPosting chỉ sinh khi mapping địa chỉ đủ rõ; không gắn schema thiếu trường để có vẻ đạt SEO.

## Verification

Unit test eligibility/DTO/query/SEO; API test qua Nest thật với repository in-memory chỉ trong tests. E2E dùng server fixture độc lập + build Next production, kiểm tra HTTP/HTML/redirect/proxy. MySQL integration sẽ chạy chỉ khi có DB test chuyên biệt; không dùng DB XAMPP đang có của người dùng. Ghi rõ nếu chưa chạy DB integration.

## Rollback

Chưa sửa entrypoint/docker legacy. Dừng Node services, tiếp tục chạy `scripts/dev-php.ps1` như trước. Không ghi database trong spec này, không cần rollback schema. Không triển khai public khi P0 của spec 003 chưa đóng.

## Quyết định sau kiểm thử

External rewrite của Next 16.4.2 không giữ header noindex đã cấu hình trong ca HTTP với upstream. Thay bằng catch-all route handler có allowlist, upstream cố định theo env, body tối đa 12 MiB, redirect manual, cookie/CSRF forwarding, header private/noindex đặt sau upstream. Test phải xác nhận các thuộc tính này trước khi đóng PUB-07.
