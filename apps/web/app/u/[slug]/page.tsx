import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  fetchPublicProfile,
  PublicProfile,
} from "../../../components/public-profile";
import { metadata } from "../../../lib/seo";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const clean = decodeURIComponent(slug).replace(/^@+/, "").trim();
  if (!/^[a-zA-Z0-9._-]{1,80}$/.test(clean)) {
    return {
      title: "Không tìm thấy trang",
      robots: { index: false, follow: false },
    };
  }
  const person = await fetchPublicProfile(clean);
  if (!person) {
    return {
      title: "Không tìm thấy trang",
      robots: { index: false, follow: false },
    };
  }
  const headline = person.profile.headline || "Thành viên HMB Life";
  const summary =
    person.profile.about?.slice(0, 155) ||
    `Xem hồ sơ nghề nghiệp, bài viết và kết nối với ${person.profile.fullName} (${headline}) trên HMB Life.`;
  return metadata(
    `${person.profile.fullName} — ${headline}`,
    summary,
    `/u/${encodeURIComponent(clean)}`,
  );
}

export default async function PublicProfilePage({ params }: Props) {
  const { slug } = await params;
  const clean = decodeURIComponent(slug).replace(/^@+/, "").trim();
  if (!/^[a-zA-Z0-9._-]{1,80}$/.test(clean)) notFound();
  return <PublicProfile slug={clean} />;
}
