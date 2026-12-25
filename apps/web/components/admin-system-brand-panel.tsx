"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { accountRequest } from "../lib/account";
import {
  CheckCircle,
  Copy,
  Database,
  Image as ImageIcon,
  Plus,
  QrCode,
  ShieldCheck,
  Trash,
} from "@phosphor-icons/react";

type SystemHealth = {
  runtime: {
    nodeVersion: string;
    uptimeSeconds: number;
    rssMb: number;
    heapUsedMb: number;
    fileStorageMode: string;
    httpsEnforced: boolean;
  };
  database: {
    connected: boolean;
    engineVersion: string;
    tableCount: number;
  };
  assetsCount: number;
  ai: {
    provider: string;
    hasGeminiKey: boolean;
    hasOpenAiKey: boolean;
    activeFastModel: string;
    activeBalancedModel: string;
  };
  vietQr: {
    bankName: string;
    accountName: string;
    accountNumber: string;
    noteHint: string;
  };
  brand: {
    brandName: string;
    tagline: string;
    logoLightUrl: string;
    logoDarkUrl: string;
    defaultPalette: string;
  };
};

type AssetItem = {
  id: string;
  slug: string;
  kind: string;
  category: string;
  name: string;
  assetUrl: string;
  themeVariant: string;
  tags: string[];
};

const ASSET_KIND_LABELS: Record<string, string> = {
  ALL: "Tất cả",
  BRAND_LOGO: "Logo HMB Life",
  COMPANY_LOGO: "Thư viện Logo Doanh nghiệp",
  HERO_BANNER: "Banner Trang chủ",
  COVER_PRESET: "Ảnh bìa mẫu",
  AVATAR_PRESET: "Avatar mẫu",
};

export type BrandSystemSubTab = "identity" | "vietqr" | "assets";

export function AdminSystemBrandPanel({
  activeSubTab,
  onNotify,
}: {
  activeSubTab?: BrandSystemSubTab;
  onNotify: (msg: string) => void;
}) {
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [assets, setAssets] = useState<AssetItem[]>([]);
  const [kindFilter, setKindFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [savingBrand, setSavingBrand] = useState(false);
  const [savingVietQr, setSavingVietQr] = useState(false);
  const [addingAsset, setAddingAsset] = useState(false);

  const [brandForm, setBrandForm] = useState({
    brandName: "HMB Life",
    tagline: "Cơ hội phù hợp, bước tiến của bạn",
    logoLightUrl: "/images/hmb-life-logo.png",
    logoDarkUrl: "/images/hmb-life-logo-dark.png",
    defaultPalette: "forest",
  });

  const [vietQrForm, setVietQrForm] = useState({
    bankName: "MB Bank (Ngân hàng Quân đội)",
    accountName: "CONG TY TNHH CONG NGHE HMB LIFE",
    accountNumber: "",
    noteHint: "Giữ đúng mã đơn hàng khi chuyển khoản để hệ thống kích hoạt nhanh",
  });

  const [newAsset, setNewAsset] = useState({
    kind: "COMPANY_LOGO",
    category: "Công nghệ",
    name: "",
    assetUrl: "",
    themeVariant: "ANY",
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [h, lib] = await Promise.all([
        accountRequest("admin/system/health"),
        accountRequest("assets/library"),
      ]);
      setHealth(h as SystemHealth);
      setAssets(Array.isArray(lib?.items) ? (lib.items as AssetItem[]) : []);
      if (h?.brand) {
        setBrandForm({
          brandName: String(h.brand.brandName || "HMB Life"),
          tagline: String(h.brand.tagline || ""),
          logoLightUrl: String(h.brand.logoLightUrl || "/images/hmb-life-logo.png"),
          logoDarkUrl: String(h.brand.logoDarkUrl || "/images/hmb-life-logo-dark.png"),
          defaultPalette: String(h.brand.defaultPalette || "forest"),
        });
      }
      if (h?.vietQr) {
        setVietQrForm({
          bankName: String(h.vietQr.bankName || ""),
          accountName: String(h.vietQr.accountName || ""),
          accountNumber: String(h.vietQr.accountNumber || ""),
          noteHint: String(h.vietQr.noteHint || ""),
        });
      }
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Không thể tải trạng thái hệ thống.",
      );
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function saveBrand(e: FormEvent) {
    e.preventDefault();
    setSavingBrand(true);
    try {
      await accountRequest("admin/system/brand", "PUT", brandForm);
      onNotify("Đã cập nhật nhận diện thương hiệu HMB Life.");
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Không thể lưu thương hiệu.");
    } finally {
      setSavingBrand(false);
    }
  }

  async function saveVietQr(e: FormEvent) {
    e.preventDefault();
    setSavingVietQr(true);
    try {
      await accountRequest("admin/system/vietqr", "PUT", vietQrForm);
      onNotify("Đã lưu thông tin thanh toán VietQR vào MySQL.");
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Không thể lưu cấu hình VietQR.");
    } finally {
      setSavingVietQr(false);
    }
  }

  async function addAsset(e: FormEvent) {
    e.preventDefault();
    if (!newAsset.name.trim() || !newAsset.assetUrl.trim()) {
      onNotify("Vui lòng nhập tên và đường dẫn logo/tài nguyên.");
      return;
    }
    setAddingAsset(true);
    try {
      await accountRequest("admin/assets", "POST", newAsset);
      setNewAsset({
        kind: "COMPANY_LOGO",
        category: "Công nghệ",
        name: "",
        assetUrl: "",
        themeVariant: "ANY",
      });
      onNotify("Đã thêm logo/tài nguyên mới vào Thư viện.");
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Không thể thêm tài nguyên.");
    } finally {
      setAddingAsset(false);
    }
  }

  async function deleteAsset(id: string) {
    try {
      await accountRequest(`admin/assets/${id}`, "DELETE");
      setAssets((prev) => prev.filter((item) => item.id !== id));
      onNotify("Đã ẩn tài nguyên khỏi Thư viện.");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Không thể xóa tài nguyên.");
    }
  }

  function copyUrl(url: string) {
    if (navigator.clipboard) {
      void navigator.clipboard.writeText(url);
      onNotify(`Đã sao chép đường dẫn: ${url}`);
    }
  }

  const filteredAssets =
    kindFilter === "ALL"
      ? assets
      : assets.filter((a) => a.kind === kindFilter);

  if (loading && !health) {
    return <p className="adm-empty-cell">Đang tải thông số hệ thống và Thư viện Logo…</p>;
  }

  const showIdentity = !activeSubTab || activeSubTab === "identity";
  const showVietQr = !activeSubTab || activeSubTab === "vietqr";
  const showAssets = !activeSubTab || activeSubTab === "assets";

  return (
    <section className="adm-section">
      <div className="adm-section-head">
        <div>
          <h2>
            {activeSubTab === "identity"
              ? "Nhận diện Thương hiệu"
              : activeSubTab === "vietqr"
                ? "Tài khoản Thanh toán VietQR"
                : activeSubTab === "assets"
                  ? "Thư viện Logo & Tài nguyên"
                  : "Thương hiệu & Thư viện Logo"}
          </h2>
          <p>
            {activeSubTab === "identity"
              ? "Cập nhật tên nền tảng, khẩu hiệu và bộ logo sáng/tối hiển thị toàn hệ thống."
              : activeSubTab === "vietqr"
                ? "Thiết lập thông tin tài khoản ngân hàng nhận thanh toán gói dịch vụ tự động qua VietQR."
                : activeSubTab === "assets"
                  ? "Quản lý kho logo doanh nghiệp, banner trang chủ, ảnh bìa và avatar mẫu lưu trong MySQL."
                  : "Quản lý bộ nhận diện thương hiệu, kho logo doanh nghiệp và thông tin thanh toán VietQR."}
          </p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => void loadAll()}>
          Làm mới
        </button>
      </div>

      {(showIdentity || showVietQr) && (
      <div className="adm-brand-form-grid" style={activeSubTab ? { gridTemplateColumns: "minmax(0, 620px)" } : undefined}>
        {showIdentity && (
        <form className="adm-sys-card" onSubmit={saveBrand}>
          <small>
            <ImageIcon size={14} style={{ verticalAlign: "-2px", marginRight: 5 }} />
            Cấu hình Nhận diện Thương hiệu
          </small>
          <label>
            Tên nền tảng
            <input
              className="input-field"
              value={brandForm.brandName}
              onChange={(e) =>
                setBrandForm((f) => ({ ...f, brandName: e.target.value }))
              }
            />
          </label>
          <label>
            Khẩu hiệu
            <input
              className="input-field"
              value={brandForm.tagline}
              onChange={(e) =>
                setBrandForm((f) => ({ ...f, tagline: e.target.value }))
              }
            />
          </label>
          <label>
            Logo nền sáng
            <input
              className="input-field"
              value={brandForm.logoLightUrl}
              onChange={(e) =>
                setBrandForm((f) => ({ ...f, logoLightUrl: e.target.value }))
              }
            />
          </label>
          <label>
            Logo nền tối
            <input
              className="input-field"
              value={brandForm.logoDarkUrl}
              onChange={(e) =>
                setBrandForm((f) => ({ ...f, logoDarkUrl: e.target.value }))
              }
            />
          </label>
          <button type="submit" className="btn btn-primary" disabled={savingBrand}>
            {savingBrand ? "Đang lưu…" : "Lưu nhận diện"}
          </button>
        </form>
        )}

        {showVietQr && (
        <form className="adm-sys-card" onSubmit={saveVietQr}>
          <small>
            <QrCode size={14} style={{ verticalAlign: "-2px", marginRight: 5 }} />
            Thông tin Ngân hàng Thanh toán VietQR
          </small>
          <label>
            Tên ngân hàng
            <input
              className="input-field"
              value={vietQrForm.bankName}
              onChange={(e) =>
                setVietQrForm((f) => ({ ...f, bankName: e.target.value }))
              }
            />
          </label>
          <label>
            Chủ tài khoản
            <input
              className="input-field"
              value={vietQrForm.accountName}
              onChange={(e) =>
                setVietQrForm((f) => ({ ...f, accountName: e.target.value }))
              }
            />
          </label>
          <label>
            Số tài khoản
            <input
              className="input-field"
              value={vietQrForm.accountNumber}
              placeholder="Nhập số tài khoản nhận thanh toán"
              onChange={(e) =>
                setVietQrForm((f) => ({ ...f, accountNumber: e.target.value }))
              }
            />
          </label>
          <label>
            Ghi chú chuyển khoản
            <input
              className="input-field"
              value={vietQrForm.noteHint}
              onChange={(e) =>
                setVietQrForm((f) => ({ ...f, noteHint: e.target.value }))
              }
            />
          </label>
          <button type="submit" className="btn btn-primary" disabled={savingVietQr}>
            {savingVietQr ? "Đang lưu…" : "Lưu cấu hình VietQR"}
          </button>
        </form>
        )}
      </div>
      )}

      {showAssets && (
      <>
      <div className="adm-sys-card" style={{ marginBottom: 18 }}>
        <small>
          <Plus size={14} style={{ verticalAlign: "-2px", marginRight: 5 }} />
          Thêm Logo / Tài nguyên mới vào Thư viện (Lưu trực tiếp vào MySQL)
        </small>
        <form
          onSubmit={addAsset}
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
            gap: 10,
            alignItems: "end",
          }}
        >
          <label>
            Phân loại
            <select
              className="input-field"
              value={newAsset.kind}
              onChange={(e) => setNewAsset((f) => ({ ...f, kind: e.target.value }))}
            >
              <option value="COMPANY_LOGO">Logo Doanh nghiệp</option>
              <option value="BRAND_LOGO">Logo HMB Life</option>
              <option value="HERO_BANNER">Banner Trang chủ</option>
              <option value="COVER_PRESET">Ảnh bìa mẫu</option>
              <option value="AVATAR_PRESET">Avatar mẫu</option>
            </select>
          </label>
          <label>
            Nhóm ngành
            <input
              className="input-field"
              value={newAsset.category}
              onChange={(e) =>
                setNewAsset((f) => ({ ...f, category: e.target.value }))
              }
            />
          </label>
          <label>
            Tên hiển thị
            <input
              className="input-field"
              placeholder="VD: Logo Công nghệ ABC"
              value={newAsset.name}
              onChange={(e) => setNewAsset((f) => ({ ...f, name: e.target.value }))}
            />
          </label>
          <label>
            Đường dẫn (/images/... hoặc HTTPS)
            <input
              className="input-field"
              placeholder="/images/logos/logo-tech-saas.svg"
              value={newAsset.assetUrl}
              onChange={(e) =>
                setNewAsset((f) => ({ ...f, assetUrl: e.target.value }))
              }
            />
          </label>
          <button type="submit" className="btn btn-primary" disabled={addingAsset}>
            {addingAsset ? "Đang thêm…" : "Thêm vào thư viện"}
          </button>
        </form>
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
        {Object.entries(ASSET_KIND_LABELS).map(([k, label]) => (
          <button
            key={k}
            type="button"
            className={`btn ${kindFilter === k ? "btn-primary" : "btn-secondary"}`}
            onClick={() => setKindFilter(k)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="adm-asset-grid">
        {filteredAssets.map((item) => (
          <div key={item.id} className="adm-asset-card">
            <div
              className={`adm-asset-preview ${item.themeVariant === "DARK" ? "is-dark" : ""}`}
            >
              <img src={item.assetUrl} alt={item.name} loading="lazy" />
            </div>
            <div className="adm-asset-meta">
              <strong title={item.name}>{item.name}</strong>
              <span>
                {item.category} · {item.kind}
              </span>
            </div>
            <div className="adm-asset-actions">
              <button
                type="button"
                className="btn btn-secondary"
                style={{ flex: 1, fontSize: 12 }}
                onClick={() => copyUrl(item.assetUrl)}
              >
                <Copy size={14} /> Sao chép URL
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                aria-label={`Ẩn ${item.name}`}
                onClick={() => void deleteAsset(item.id)}
              >
                <Trash size={14} />
              </button>
            </div>
          </div>
        ))}
      </div>
      </>
      )}
    </section>
  );
}
