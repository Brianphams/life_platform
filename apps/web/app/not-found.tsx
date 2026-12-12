import Link from "next/link";
export default function NotFound() {
  return (
    <section className="empty">
      <p className="eyebrow">404</p>
      <h1>Không tìm thấy trang.</h1>
      <p>Trang không tồn tại hoặc chưa được công khai.</p>
      <Link className="button" href="/jobs">
        Khám phá việc làm →
      </Link>
    </section>
  );
}
