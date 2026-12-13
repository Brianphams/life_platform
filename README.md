# HMB Life — AI Career, Recruitment & Learning Platform

**HMB Life** là nền tảng sự nghiệp, tuyển dụng, luyện phỏng vấn AI và học tập tương tác đa ngành, được xây dựng theo kiến trúc **Monorepo TypeScript** (**Next.js App Router** + **NestJS** + **MariaDB**) kết hợp microservice **Python FastAPI** cho sàng lọc CV tự động.

---

## Tính năng cốt lõi

- **Tài khoản, Hồ sơ & Mạng lưới:** Đăng ký/đăng nhập (`bcryptjs`, `HMAC-SHA256` CSRF, phiên kép `SHA-256`), hồ sơ nghề nghiệp, 2 loại tích độc lập (*Tích Xác minh* & *Tích Sao tích cực*), gợi ý kết nối chuyên môn (PYMK Adamic-Adar), bảng tin đa dạng tác giả, nhắn tin 1-1 & nhóm.
- **CV Studio & Tuyển dụng ATS:** Tạo/tải CV PDF/DOCX, nộp đơn & theo dõi trạng thái, sàng lọc CV tự động bằng AI (`40% Kỹ năng · 30% Kinh nghiệm · 20% Học vấn · 10% Bổ sung`, xếp hạng `A+ → D`), điều phối HR theo SLA 48h, HR Interview Kit chống thiên kiến, chấm Scorecard 1–5 và gửi Offer tự mở Onboarding 30–60–90 ngày.
- **Company RAG & Sổ tay Nội bộ:** Hỏi đáp tri thức công khai (`PUBLIC`) và sổ tay nội bộ (`INTERNAL`) cách ly tuyệt đối theo tổ chức, truy xuất lai Okapi BM25 + Semantic + RRF kèm cổng từ chối trung thực (*Abstain Gate*).
- **Phỏng vấn Thử AI & NotebookLM Studio:** Phỏng vấn bằng giọng nói (**Zero Audio Retention** STT, đệm đĩa TTS, phân tích WPM & từ đệm tiếng Việt) hoặc văn bản chấm 4 tiêu chí Rubric; tạo bộ Slide từ 1–8 tài liệu giữ nguyên hình gốc, bôi đen hỏi Gia sư AI qua **SSE Streaming** và ôn tập lặp lại ngắt quãng **SM-2-Lite**.
- **Doanh nghiệp, Quảng cáo VIP & Quản trị:** Phân quyền kép **Dual RBAC** (**10 quyền Tổ chức** + **10 quyền Quản trị** kèm 3 cổng bảo vệ), ví doanh nghiệp & đấu giá quảng cáo giá nhì (GSP) / Ghim Top VIP, gói B2C/B2B thanh toán **VietQR MB Bank**, bộ lọc an toàn nội dung 2 tầng, **AI Gateway** chuyển đổi nóng OpenAI/Gemini, **AI Cache 3 tầng** và **Audit Log**.

---

## Cấu trúc thư mục

```text
.
├── apps/
│   ├── web/                 # Next.js App Router (26 nhóm route, SSR & UI)
│   ├── api/                 # NestJS REST & SSE API (12 Controllers, AI Gateway, Cache, Worker)
│   └── ai-service/          # Python FastAPI CV extraction & screening (:8000)
├── packages/
│   └── contracts/           # Shared TypeScript contracts & validation helpers
├── database/                # 15 SQL migrations chuẩn MariaDB/MySQL (001 → 015, 84 bảng)
├── scripts/
│   ├── host-life.mjs        # Process supervisor cục bộ (auto-restart & hot-reload)
│   ├── setup-local-db.mjs   # Khởi tạo MariaDB cục bộ
│   ├── migrate-cloud-db.mjs # Áp dụng migration lên CSDL đích
│   ├── bootstrap-life-admin.mjs
│   ├── migrations/          # Các script nâng cấp lược đồ theo từng phiên bản
│   ├── seed/                # Script & dữ liệu seed hệ sinh thái, câu hỏi, khóa học
│   └── verify/              # Script kiểm tra nhanh sau triển khai
├── deploy/
│   └── nginx/               # Cấu hình Reverse Proxy Nginx
├── tests/
│   └── typescript/          # Bộ kiểm thử API, thuật toán, hợp đồng và web smoke
├── docker-compose.yml       # Chạy toàn bộ stack bằng Docker
└── Makefile                 # Phím tắt dev / build / test / smoke
```

---

## Cài đặt & Chạy cục bộ

### Yêu cầu môi trường
- **Node.js** `>= 22.12.0` & **npm**
- **MariaDB 10.x** hoặc **MySQL 8.x**
- **Python 3.11+** (tùy chọn, dùng cho `apps/ai-service` sàng lọc CV)

### 1. Cài đặt phụ thuộc & biến môi trường

```powershell
npm ci
Copy-Item apps/api/.env.example apps/api/.env
Copy-Item apps/web/.env.example apps/web/.env.local
```

Cấu hình tối thiểu trong `apps/api/.env`:
- `DATABASE_URL`: chuỗi kết nối MariaDB/MySQL (`talentflow`)
- `AUTH_SECRET`: chuỗi ngẫu nhiên tối thiểu 32 ký tự
- `STORAGE_ROOT`: đường dẫn tuyệt đối tới thư mục lưu tệp riêng

### 2. Khởi tạo cơ sở dữ liệu

Áp dụng lần lượt các tệp migration trong `database/001_domain.sql` → `database/015_ai_cache_slide_embeddings.sql` lên CSDL đã xác nhận (hoặc dùng `node scripts/setup-local-db.mjs` cho môi trường cục bộ).

### 3. Build & Chạy dịch vụ

```powershell
# Build toàn bộ workspace (contracts, api, web)
npm run build

# Chạy chế độ phát triển (mỗi lệnh 1 terminal)
npm run dev:api
npm run dev:web
npm run worker -w @talentflow/api
```

Hoặc chạy bản production cục bộ tự giám sát tiến trình:

```powershell
node scripts/host-life.mjs
```

### 4. Chạy Python AI Screening Service (tùy chọn)

```powershell
cd apps/ai-service
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload --port 8000
```

---

## Chạy bằng Docker

```bash
cp .env.example .env
# Cập nhật các biến bí mật trong .env trước khi chạy
docker compose up --build
```

---

## Kiểm thử & Kiểm tra chất lượng

```bash
npm run typecheck      # Kiểm tra kiểu TypeScript toàn monorepo
npm test               # Chạy unit & domain tests (algorithms, contracts, api, identity)
npm run test:web       # Kiểm tra build & smoke test giao diện web
python -m pytest apps/ai-service/tests -q
```
