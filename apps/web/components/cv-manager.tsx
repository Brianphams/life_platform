"use client";
import { Fragment, useEffect, useState } from "react";
import { accountRequest } from "../lib/account";
type Cv = {
  id: string;
  fileName: string;
  fileSize: number;
  isPrimary: boolean;
};
type ParsedCv = {
  skills: string[];
  languages: string[];
  certifications: string[];
  sections: { title: string; content: string }[];
};
export function CvManager() {
  const [items, setItems] = useState<Cv[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [ready, setReady] = useState(false),
    [parsed, setParsed] = useState<Record<string, ParsedCv>>({}),
    [selected, setSelected] = useState<
      Record<
        string,
        { skills: string[]; languages: string[]; certifications: string[] }
      >
    >({});
  async function load() {
    try {
      setItems(await accountRequest("users/me/cv"));
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể tải CV.");
    } finally {
      setReady(true);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  async function upload(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      setError("Tệp CV không được vượt quá 3 MB.");
      input.value = "";
      return;
    }
    setBusy(true);
    setError("");
    try {
      const contentBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () =>
          typeof reader.result === "string"
            ? resolve(reader.result)
            : reject(new Error("Không đọc được tệp."));
        reader.onerror = () => reject(new Error("Không đọc được tệp."));
        reader.readAsDataURL(file);
      });
      await accountRequest("users/me/cv", "POST", {
        fileName: file.name,
        contentBase64,
      });
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể tải CV.");
    } finally {
      setBusy(false);
      input.value = "";
    }
  }
  async function primary(id: string) {
    setBusy(true);
    try {
      await accountRequest(`users/me/cv/${id}/primary`, "PATCH");
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Không thể cập nhật CV.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function remove(id: string) {
    setBusy(true);
    try {
      await accountRequest(`users/me/cv/${id}`, "DELETE");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể xóa CV.");
    } finally {
      setBusy(false);
    }
  }
  async function parse(id: string) {
    setBusy(true);
    setError("");
    try {
      const result = (await accountRequest(
        `users/me/cv/${id}/parsed`,
      )) as ParsedCv;
      setParsed((current) => ({ ...current, [id]: result }));
      setSelected((current) => ({
        ...current,
        [id]: { skills: [], languages: [], certifications: [] },
      }));
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Không thể phân tích CV.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function autofill(id: string) {
    setBusy(true);
    setError("");
    try {
      await accountRequest(
        `users/me/cv/${id}/autofill`,
        "POST",
        selected[id] || { skills: [], languages: [], certifications: [] },
      );
      setError(
        "Đã thêm các mục được chọn vào hồ sơ. Hãy kiểm tra lại thông tin trước khi dùng.",
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Không thể điền hồ sơ.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="cv-manager">
      <h2>CV tải lên</h2>
      <p>Chọn PDF hoặc DOCX, tối đa 3 MB.</p>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {!ready && <p role="status">Đang tải danh sách CV…</p>}
      {ready && !items.length && !error && <p>Bạn chưa tải CV nào lên.</p>}
      <ul>
        {items.map((item) => (
          <Fragment key={item.id}>
            <li>
              <div>
                <strong>{item.fileName}</strong>
                <span>
                  {item.isPrimary
                    ? "CV chính"
                    : `${Math.ceil(item.fileSize / 1024)} KB`}
                </span>
              </div>
              <div>
                {!item.isPrimary && (
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => void primary(item.id)}
                  >
                    Đặt làm CV chính
                  </button>
                )}
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() => void parse(item.id)}
                >
                  Phân tích & điền hồ sơ
                </button>
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() => void remove(item.id)}
                >
                  Xóa
                </button>
              </div>
            </li>
            {parsed[item.id] && (
              <li className="cv-parse-review" key={`${item.id}-parse`}>
                <div>
                  <strong>Đề xuất trích từ CV</strong>
                  <p>
                    Chỉ chọn thông tin đúng; các mục này chưa được xác minh.
                  </p>
                </div>
                {(["skills", "languages", "certifications"] as const).map(
                  (kind) => (
                    <fieldset key={kind}>
                      <legend>
                        {kind === "skills"
                          ? "Kỹ năng"
                          : kind === "languages"
                            ? "Ngôn ngữ"
                            : "Chứng chỉ"}
                      </legend>
                      {parsed[item.id][kind].length ? (
                        parsed[item.id][kind].map((value) => (
                          <label key={value}>
                            <input
                              type="checkbox"
                              checked={
                                selected[item.id]?.[kind].includes(value) ||
                                false
                              }
                              onChange={(event) =>
                                setSelected((current) => {
                                  const next = current[item.id] || {
                                    skills: [],
                                    languages: [],
                                    certifications: [],
                                  };
                                  return {
                                    ...current,
                                    [item.id]: {
                                      ...next,
                                      [kind]: event.target.checked
                                        ? [...next[kind], value]
                                        : next[kind].filter(
                                            (entry) => entry !== value,
                                          ),
                                    },
                                  };
                                })
                              }
                            />{" "}
                            {value}
                          </label>
                        ))
                      ) : (
                        <p>Chưa phát hiện mục nào.</p>
                      )}
                    </fieldset>
                  ),
                )}
                {parsed[item.id].sections.map((section) => (
                  <details key={section.title}>
                    <summary>{section.title}</summary>
                    <p>{section.content}</p>
                  </details>
                ))}
                <button disabled={busy} onClick={() => void autofill(item.id)}>
                  Thêm mục đã chọn vào hồ sơ
                </button>
              </li>
            )}
          </Fragment>
        ))}
      </ul>
      <label className="button upload-control">
        {busy ? "Đang xử lý…" : "Tải CV lên"}
        <input
          type="file"
          accept="application/pdf,.pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.docx"
          onChange={upload}
          disabled={busy}
        />
      </label>
    </section>
  );
}
