"use client";
export default function ErrorPage() {
  return (
    <section className="empty" role="alert">
      <h1>Chưa thể tải dữ liệu.</h1>
      <p>Kết nối tạm thời gián đoạn. Vui lòng thử lại sau ít phút.</p>
      <button onClick={() => window.location.reload()}>Thử lại</button>
    </section>
  );
}
