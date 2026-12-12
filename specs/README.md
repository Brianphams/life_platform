# SDD delivery map

Nguồn yêu cầu: audit 18/10/2026 và quyết định triển khai theo SDD. Workflow: **spec → plan → tasks → implementation → verification**.

| Spec                    | Phạm vi                                                                           | Trạng thái                                                                                          |
| ----------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| 001-public-platform     | Public read API, Next.js home/jobs/company, SEO                                   | Historical first slice; its temporary PHP bridge is retired by SDD 002                              |
| 002-full-typescript     | Full React/NestJS cutover, business workflows, remove PHP runtime                 | Code cutover implemented; isolated DB migration/integration and production integrations remain open |
| 002-screening-evidence  | Sửa parser/scoring, unknown/evidence, version cache và hợp đồng AI                | Backlog; không được dùng điểm hiện tại để tự loại ứng viên                                          |
| 003-identity-privacy    | Email verification/reset, DTO privacy, session/CSRF, runtime/deployment hardening | Implemented in part under 002; live mail delivery and DB integration gate remain                    |
| 004-candidate-documents | Profile, upload, CV builder/PDF, migration localStorage                           | Backlog                                                                                             |
| 005-recruitment-worker  | ATS, lifecycle, offers, outbox/idempotency, worker cutover                        | Backlog                                                                                             |
| 006-social-messaging    | Social, chat, moderation, goals                                                   | Backlog                                                                                             |
| 007-cutover             | Database parity, tải, URL crawl, rollout/rollback                                 | Backlog                                                                                             |

Các hàng backlog là phạm vi đã định hướng, chưa phải spec được nghiệm thu. Không coi hoàn thành 001 là đã chuyển toàn bộ PHP.

## 008-stitch-interface

Yêu cầu thiết kế ngày 21/10/2026: đồng bộ giao diện theo mẫu Stitch và tham khảo cách tổ chức điều hướng LinkedIn. Chi tiết: [spec](008-stitch-interface/spec.md), [design](../apps/web/DESIGN.md). Đây là phạm vi giao diện và phản hồi thao tác; không thay thế các điều kiện triển khai backend của SDD 002.
