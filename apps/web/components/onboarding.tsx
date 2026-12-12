"use client";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { accountRequest } from "../lib/account";

type Check = { key: string; label: string; section: string; done: boolean };
type Profile = {
  fullName: string;
  headline?: string | null;
  about?: string | null;
  location?: string | null;
};
type Checklist = {
  completion: number;
  profileCompleteness: number;
  items: Check[];
};
const target: Record<string, string> = {
  experience: "experiences",
  education: "educations",
  skills: "skills",
  projects: "projects",
  certifications: "certifications",
  cv: "cv-builder",
  basic: "profile",
  languages: "profile",
  links: "profile",
};

export function Onboarding() {
  const [checklist, setChecklist] = useState<Checklist | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  async function load() {
    const [checks, data] = await Promise.all([
      accountRequest("users/me/onboarding-checklist"),
      accountRequest("users/me/profile"),
    ]);
    setChecklist(checks);
    setProfile(data.profile);
  }
  useEffect(() => {
    void load().catch((cause) =>
      setError(
        cause instanceof Error ? cause.message : "Không tải được checklist.",
      ),
    );
  }, []);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await accountRequest(
        "users/me/profile",
        "PATCH",
        Object.fromEntries(new FormData(event.currentTarget)),
      );
      await load();
      setStatus("Đã lưu hồ sơ và cập nhật checklist.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể lưu hồ sơ.");
    } finally {
      setBusy(false);
    }
  }
  const next = checklist?.items.find((item) => !item.done);
  return (
    <section className="onboarding-page">
      <header className="onboarding-heading">
        <div>
          <p className="eyebrow">BẮT ĐẦU VỚI LIFE</p>
          <h1>Hoàn thiện hồ sơ</h1>
          <p>
            Hồ sơ đầy đủ giúp nhà tuyển dụng nhìn rõ thế mạnh và kinh nghiệm của
            bạn.
          </p>
        </div>
        <Link className="secondary button" href="/profile">
          Mở hồ sơ chi tiết
        </Link>
      </header>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {status && (
        <p className="form-success" role="status">
          {status}
        </p>
      )}
      <section className="onboarding-progress">
        <div>
          <div>
            <p className="eyebrow">TIẾN ĐỘ HỒ SƠ</p>
            <h2>
              {checklist?.completion === 100
                ? "Bạn đã sẵn sàng ứng tuyển."
                : "Từng bước hoàn thiện hồ sơ."}
            </h2>
          </div>
          <strong>{checklist?.completion ?? 0}%</strong>
        </div>
        <progress
          max={100}
          value={checklist?.completion || 0}
          aria-label="Tiến độ hoàn thiện hồ sơ"
        />
      </section>
      {profile && (
        <section className="onboarding-quick">
          <h2>Cập nhật nhanh</h2>
          <p>
            Điền các thông tin cơ bản; những phần còn lại có thể bổ sung từ hồ
            sơ.
          </p>
          <form onSubmit={save}>
            <div className="onboarding-fields">
              <label>
                Họ tên
                <input
                  name="fullName"
                  defaultValue={profile.fullName || ""}
                  maxLength={120}
                  required
                />
              </label>
              <label>
                Chức danh
                <input
                  name="headline"
                  defaultValue={profile.headline || ""}
                  maxLength={160}
                  placeholder="Ví dụ: Product Designer"
                />
              </label>
              <label>
                Địa điểm
                <input
                  name="location"
                  defaultValue={profile.location || ""}
                  maxLength={120}
                />
              </label>
              <label className="onboarding-about">
                Giới thiệu
                <textarea
                  name="about"
                  defaultValue={profile.about || ""}
                  maxLength={5000}
                  rows={3}
                />
              </label>
            </div>
            <button disabled={busy}>
              {busy ? "Đang lưu…" : "Lưu thông tin"}
            </button>
          </form>
        </section>
      )}
      <section className="onboarding-checklist">
        <div className="onboarding-section-title">
          <div>
            <p className="eyebrow">CHECKLIST CỦA BẠN</p>
            <h2>Các bước tiếp theo</h2>
          </div>
          <span>
            {checklist?.items.filter((item) => item.done).length || 0} /{" "}
            {checklist?.items.length || 0} hoàn thành
          </span>
        </div>
        <ol>
          {checklist?.items.map((item) => (
            <li
              className={`${item.done ? "done" : ""} ${next?.key === item.key ? "next" : ""}`}
              key={item.key}
            >
              <span className="onboarding-check" aria-hidden="true">
                {item.done ? "✓" : "·"}
              </span>
              <span>{item.label}</span>
              {!item.done && (
                <Link
                  className="secondary button"
                  href={
                    target[item.key] === "experiences" ||
                    target[item.key] === "educations" ||
                    target[item.key] === "skills" ||
                    target[item.key] === "projects" ||
                    target[item.key] === "certifications"
                      ? "/profile"
                      : `/${target[item.key] || "profile"}`
                  }
                >
                  Làm ngay →
                </Link>
              )}
            </li>
          ))}
        </ol>
      </section>
    </section>
  );
}
