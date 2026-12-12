import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const runtime = "nodejs";
export const size = { width: 64, height: 64 };
export const contentType = "image/png";

export default async function Icon() {
  const logo = await readFile(join(process.cwd(), "public/images/hmb-life-logo.png"));
  return new ImageResponse(
    <div style={{ width: 64, height: 64, display: "flex", overflow: "hidden", background: "#17213a", borderRadius: 14 }}>
      <img src={`data:image/png;base64,${logo.toString("base64")}`} width={192} height={64} alt="" style={{ width: 192, height: 64, flexShrink: 0 }} />
    </div>,
    size,
  );
}
