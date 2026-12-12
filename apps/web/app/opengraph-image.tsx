import { ImageResponse } from "next/og";

export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "64px 72px",
        background:
          "linear-gradient(135deg, #0b2434 0%, #103b36 52%, #166b4a 100%)",
        color: "#ffffff",
        fontFamily: "Segoe UI, Arial, sans-serif",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 14,
            padding: "10px 20px",
            borderRadius: 999,
            background: "rgba(112, 216, 170, 0.16)",
            border: "1px solid rgba(112, 216, 170, 0.4)",
            color: "#9ef0cb",
            fontSize: 20,
            fontWeight: 700,
            letterSpacing: "0.04em",
          }}
        >
          HMB LIFE • MẠNG LƯỚI NGHỀ NGHIỆP &amp; TUYỂN DỤNG
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        <div
          style={{
            fontSize: 66,
            fontWeight: 800,
            lineHeight: 1.12,
            letterSpacing: "-0.03em",
            maxWidth: 980,
          }}
        >
          Cơ hội phù hợp. Bước tiến sự nghiệp của bạn.
        </div>
        <div
          style={{
            fontSize: 28,
            lineHeight: 1.45,
            color: "#d6ece3",
            maxWidth: 900,
          }}
        >
          Kết nối chuyên gia, chia sẻ kiến thức chuyên môn, xây dựng CV chuẩn
          quốc tế và ứng tuyển nhanh trên HMB Life.
        </div>
      </div>

      <div style={{ display: "flex", gap: 16 }}>
        {[
          "Bảng tin nghề nghiệp",
          "Mạng lưới kết nối",
          "Việc làm chọn lọc",
          "Tạo CV thông minh",
        ].map((label) => (
          <div
            key={label}
            style={{
              padding: "12px 22px",
              borderRadius: 12,
              background: "rgba(255, 255, 255, 0.1)",
              border: "1px solid rgba(255, 255, 255, 0.18)",
              fontSize: 20,
              fontWeight: 600,
              color: "#f0fdf7",
            }}
          >
            {label}
          </div>
        ))}
      </div>
    </div>,
    size,
  );
}
