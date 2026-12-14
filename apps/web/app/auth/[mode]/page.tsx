import "../../auth-experience.css";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AuthForm } from "../../../components/auth-form";
import { LifeMark } from "../../../components/life-mark";
import { AppearanceMenu } from "../../../components/appearance-menu";
import { metadata as seoMetadata } from "../../../lib/seo";

const modeMeta: Record<string, { title: string; desc: string }> = {
  "sign-in": {
    title: "Đăng nhập",
    desc: "Đăng nhập HMB Life để kết nối đồng nghiệp, chia sẻ kinh nghiệm chuyên môn và khám phá cơ hội việc làm phù hợp.",
  },
  "sign-up": {
    title: "Đăng ký tài khoản",
    desc: "Tạo hồ sơ nghề nghiệp trên HMB Life, xây dựng CV chuẩn quốc tế và mở rộng mạng lưới chuyên gia.",
  },
  "forgot-password": {
    title: "Khôi phục mật khẩu",
    desc: "Lấy lại quyền truy cập tài khoản HMB Life của bạn một cách an toàn.",
  },
  "reset-password": {
    title: "Đặt lại mật khẩu",
    desc: "Thiết lập mật khẩu mới cho tài khoản HMB Life của bạn.",
  },
  "verify-email": {
    title: "Xác minh email",
    desc: "Hoàn tất xác minh địa chỉ email để bảo vệ tài khoản HMB Life của bạn.",
  },
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ mode: string }>;
}): Promise<Metadata> {
  const { mode } = await params;
  const info = modeMeta[mode];
  if (!info) {
    return { title: "Tài khoản", robots: { index: false, follow: false } };
  }
  return {
    ...seoMetadata(info.title, info.desc, `/auth/${mode}`, false),
    robots: { index: false, follow: false },
  };
}
const titles: Record<string, string> = {
  "sign-in": "Chào mừng trở lại.",
  "sign-up": "Bắt đầu bước tiến mới.",
  "forgot-password": "Lấy lại quyền truy cập.",
  "reset-password": "Đặt mật khẩu mới.",
  "verify-email": "Xác minh email của bạn.",
};
export default async function AuthPage({
  params,
  searchParams,
}: {
  params: Promise<{ mode: string }>;
  searchParams: Promise<{ token?: string; next?: string }>;
}) {
  const { mode } = await params;
  if (!Object.hasOwn(titles, mode)) notFound();
  const { token, next } = await searchParams;
  return (
    <section className={`auth-layout auth-layout-${mode}`}>
      <div className="auth-context">
        <div className="auth-context-inner">
          <LifeMark />
          <div className="auth-context-copy">
            <p className="auth-brand-label">Cộng đồng nghề nghiệp Life</p>
            <h1>{titles[mode]}</h1>
            <p className="auth-lede">
              {mode === "sign-up"
                ? "Tạo hồ sơ của bạn, chia sẻ hành trình và kết nối với những cơ hội phù hợp."
                : "Hồ sơ, kết nối và những cơ hội mới đang chờ bạn trong cùng một không gian."}
            </p>
          </div>
        </div>
      </div>
      <div className="auth-form-stage">
        <div className="auth-appearance">
          <AppearanceMenu />
        </div>
        <AuthForm
          mode={mode}
          token={typeof token === "string" ? token : ""}
          next={typeof next === "string" ? next : ""}
        />
      </div>
    </section>
  );
}
