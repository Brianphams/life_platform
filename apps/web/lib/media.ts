import { accountRequest } from "./account";

export async function uploadImage(file: File): Promise<string> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
    throw new Error("Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP.");
  if (file.size > 15 * 1024 * 1024)
    throw new Error("Ảnh gốc cần nhỏ hơn 15 MB.");
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Trình duyệt không thể xử lý ảnh này.");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    let encoded = "";
    for (const quality of [0.86, 0.72, 0.56, 0.42]) {
      encoded = canvas.toDataURL("image/webp", quality);
      if (encoded.startsWith("data:image/webp;") && encoded.length < 2_700_000)
        break;
    }
    if (!encoded.startsWith("data:image/webp;") || encoded.length >= 2_700_000)
      throw new Error("Ảnh sau khi nén vẫn vượt quá 2 MB. Hãy chọn ảnh khác.");
    const result = await accountRequest("files/media", "POST", {
      contentBase64: encoded,
    });
    if (typeof result?.url !== "string")
      throw new Error("Máy chủ chưa xác nhận ảnh.");
    return result.url;
  } finally {
    bitmap.close();
  }
}
