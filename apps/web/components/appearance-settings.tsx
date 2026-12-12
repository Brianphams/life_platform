"use client";
import { useEffect, useState, type FormEvent } from "react";
import { accountRequest } from "../lib/account";
import { hasLocalAppearance, palettes, savedAppearance, storeAppearance, type Appearance } from "../lib/appearance";

const names: Record<string, string> = { ocean: "Biển", forest: "Rừng", violet: "Tím", sunset: "Nắng", rose: "Hồng" };
const modes = [{ value: "light", label: "Sáng" }, { value: "dark", label: "Tối" }, { value: "system", label: "Theo thiết bị" }];

export function AppearanceSettings() {
  const [value, setValue] = useState<Appearance>({ palette: "forest", mode: "system" });
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setValue(savedAppearance());
    void accountRequest("users/me/appearance").then(data => { if (!hasLocalAppearance()) { setValue(data); storeAppearance(data); } })
      .catch(() => setMessage("Bạn có thể chọn giao diện trên thiết bị này."));
  }, []);
  function choose(next: Appearance) {
    setValue(next); setMessage("");
    try { storeAppearance(next); } catch { setMessage("Không thể lưu trên thiết bị này."); }
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true);
    try { await accountRequest("users/me/appearance", "PATCH", value); setMessage("Đã lưu giao diện vào tài khoản."); }
    catch { setMessage("Đã áp dụng trên thiết bị; chưa đồng bộ được tài khoản."); }
    finally { setBusy(false); }
  }
  return <form className="account-form" onSubmit={save}>
    <h2>Không gian mang màu sắc của bạn</h2>
    <p>Thay đổi được xem trước ngay trên trang.</p>
    <fieldset><legend>Chế độ hiển thị</legend><div className="appearance-group" role="group" aria-label="Chế độ hiển thị">{modes.map(mode => <button type="button" key={mode.value} aria-pressed={value.mode === mode.value} onClick={() => choose({ ...value, mode: mode.value })}>{mode.label}</button>)}</div></fieldset>
    <fieldset><legend>Gam màu</legend><div className="life-palette-options">{palettes.map(palette => <button type="button" key={palette} data-palette={palette} aria-pressed={value.palette === palette} onClick={() => choose({ ...value, palette })}><span className="life-palette-swatch"/><strong>{names[palette]}</strong><span>{value.palette === palette ? "Đang chọn" : "Chọn màu"}</span></button>)}</div></fieldset>
    <p role="status">{message}</p><button disabled={busy}>{busy ? "Đang lưu…" : "Lưu vào tài khoản"}</button>
  </form>;
}
