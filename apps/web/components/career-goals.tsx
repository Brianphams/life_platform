"use client";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { accountRequest } from "../lib/account";

type Milestone = {
  id: string;
  title: string;
  completed: boolean;
  category?: string;
  dueDate?: string | null;
};
type Goal = {
  id: string;
  title: string;
  targetRole: string;
  targetSalary?: string | null;
  targetCompany?: string | null;
  deadline?: string | null;
  status: string;
  progress: number;
  milestones: Milestone[];
  skillGaps: { skill: string; status?: string; recommendedAction?: string }[];
  aiAdvice: string[];
  createdAt: string;
};
type Draft = {
  title: string;
  targetRole: string;
  targetSalary: string;
  targetCompany: string;
  deadline: string;
  milestones: string;
};
const empty: Draft = {
  title: "",
  targetRole: "",
  targetSalary: "",
  targetCompany: "",
  deadline: "",
  milestones: "",
};
const legacyKey = "cv_career_goals_data";

export function CareerGoals() {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [draft, setDraft] = useState(empty);
  const [filter, setFilter] = useState("ALL");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(
    async () => setGoals(await accountRequest("users/me/goals")),
    [],
  );
  useEffect(() => {
    void (async () => {
      try {
        const rows = await accountRequest("users/me/goals");
        setGoals(rows);
        const old = localStorage.getItem(legacyKey);
        if (!rows.length && old) {
          const legacy: unknown = JSON.parse(old);
          if (Array.isArray(legacy)) {
            for (const item of legacy) {
              if (
                typeof item?.title !== "string" ||
                typeof item?.targetRole !== "string"
              )
                continue;
              await accountRequest("users/me/goals", "POST", {
                title: item.title,
                targetRole: item.targetRole,
                targetSalary: item.targetSalary,
                targetCompany: item.targetCompany,
                deadline:
                  typeof item.deadline === "string"
                    ? item.deadline.slice(0, 10)
                    : null,
                milestones: Array.isArray(item.milestones)
                  ? item.milestones
                  : [],
              });
            }
            await load();
            localStorage.removeItem(legacyKey);
          }
        }
      } catch (cause) {
        setError(
          cause instanceof Error ? cause.message : "Không tải được mục tiêu.",
        );
      }
    })();
  }, [load]);
  const visible = goals.filter(
    (goal) => filter === "ALL" || goal.status === filter,
  );
  const totalMilestones = goals.reduce(
    (sum, goal) => sum + goal.milestones.length,
    0,
  );
  const completedMilestones = goals.reduce(
    (sum, goal) =>
      sum + goal.milestones.filter((item) => item.completed).length,
    0,
  );
  const average = goals.length
    ? Math.round(
        goals.reduce((sum, goal) => sum + goal.progress, 0) / goals.length,
      )
    : 0;

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await accountRequest("users/me/goals", "POST", {
        ...draft,
        milestones: draft.milestones
          .split("\n")
          .map((title) => title.trim())
          .filter(Boolean),
      });
      setDraft(empty);
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Không thể tạo mục tiêu.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function toggle(goal: Goal, milestoneId: string, completed: boolean) {
    setBusy(true);
    setError("");
    try {
      await accountRequest(`users/me/goals/${goal.id}`, "PATCH", {
        milestones: goal.milestones.map((item) =>
          item.id === milestoneId ? { ...item, completed } : item,
        ),
      });
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Không cập nhật được cột mốc.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function remove(goal: Goal) {
    if (!window.confirm(`Xóa mục tiêu “${goal.title}”?`)) return;
    setBusy(true);
    setError("");
    try {
      await accountRequest(`users/me/goals/${goal.id}`, "DELETE");
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Không thể xóa mục tiêu.",
      );
    } finally {
      setBusy(false);
    }
  }
  function exportGoals() {
    const blob = new Blob([JSON.stringify({ [legacyKey]: goals }, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob),
      link = document.createElement("a");
    link.href = url;
    link.download = "talentflow-career-goals.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function importGoals(event: FormEvent<HTMLInputElement>) {
    const input = event.currentTarget,
      file = input.files?.[0];
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const data = JSON.parse(await file.text()),
        list = Array.isArray(data) ? data : data?.[legacyKey];
      if (!Array.isArray(list) || list.length > 100)
        throw new Error("Tệp mục tiêu không hợp lệ.");
      for (const goal of list) {
        if (
          typeof goal?.title !== "string" ||
          typeof goal?.targetRole !== "string"
        )
          throw new Error("Tệp có mục tiêu thiếu tên hoặc vị trí.");
        await accountRequest("users/me/goals", "POST", {
          title: goal.title,
          targetRole: goal.targetRole,
          targetSalary: goal.targetSalary,
          targetCompany: goal.targetCompany,
          deadline:
            typeof goal.deadline === "string"
              ? goal.deadline.slice(0, 10)
              : null,
          milestones: Array.isArray(goal.milestones) ? goal.milestones : [],
        });
      }
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Không nhập được dữ liệu.",
      );
    } finally {
      input.value = "";
      setBusy(false);
    }
  }

  return (
    <section className="goals-page">
      <header className="goals-heading">
        <div>
          <p className="eyebrow">LỘ TRÌNH PHÁT TRIỂN</p>
          <h1>Mục tiêu nghề nghiệp</h1>
          <p>Theo dõi các bước nhỏ đưa bạn tới công việc mong muốn.</p>
        </div>
        <div className="goals-heading-actions">
          <button className="secondary" type="button" onClick={exportGoals}>
            Xuất dữ liệu
          </button>
          <label className="button secondary goals-import">
            Nhập dữ liệu
            <input
              type="file"
              accept="application/json,.json"
              onChange={(event) => void importGoals(event)}
            />
          </label>
        </div>
      </header>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="goals-stats">
        <article>
          <span>Mục tiêu</span>
          <strong>{goals.length}</strong>
        </article>
        <article>
          <span>Cột mốc hoàn thành</span>
          <strong>
            {completedMilestones} / {totalMilestones}
          </strong>
        </article>
        <article>
          <span>Tiến độ trung bình</span>
          <strong>{average}%</strong>
        </article>
      </div>
      <details className="goal-create">
        <summary>+ Tạo mục tiêu nghề nghiệp</summary>
        <form onSubmit={create}>
          <div className="goal-form-grid">
            <label>
              Tên mục tiêu
              <input
                maxLength={300}
                required
                value={draft.title}
                onChange={(event) =>
                  setDraft({ ...draft, title: event.target.value })
                }
                placeholder="Ví dụ: Trở thành Senior Product Designer"
              />
            </label>
            <label>
              Vị trí mong muốn
              <input
                maxLength={160}
                required
                value={draft.targetRole}
                onChange={(event) =>
                  setDraft({ ...draft, targetRole: event.target.value })
                }
              />
            </label>
            <label>
              Mức lương mục tiêu
              <input
                maxLength={120}
                value={draft.targetSalary}
                onChange={(event) =>
                  setDraft({ ...draft, targetSalary: event.target.value })
                }
              />
            </label>
            <label>
              Công ty mục tiêu
              <input
                maxLength={160}
                value={draft.targetCompany}
                onChange={(event) =>
                  setDraft({ ...draft, targetCompany: event.target.value })
                }
              />
            </label>
            <label>
              Thời hạn
              <input
                type="date"
                value={draft.deadline}
                onChange={(event) =>
                  setDraft({ ...draft, deadline: event.target.value })
                }
              />
            </label>
            <label className="goal-milestones-input">
              Cột mốc, mỗi dòng một mục
              <textarea
                rows={4}
                value={draft.milestones}
                onChange={(event) =>
                  setDraft({ ...draft, milestones: event.target.value })
                }
                placeholder="Cập nhật portfolio\nHoàn thành khóa học chuyên môn\nỨng tuyển vào vị trí phù hợp"
              />
            </label>
          </div>
          <button disabled={busy}>{busy ? "Đang lưu…" : "Lưu mục tiêu"}</button>
        </form>
      </details>
      <div className="goals-filter" role="group" aria-label="Lọc mục tiêu">
        {[
          ["ALL", "Tất cả"],
          ["IN_PROGRESS", "Đang thực hiện"],
          ["COMPLETED", "Hoàn thành"],
        ].map(([key, label]) => (
          <button
            type="button"
            className={filter === key ? "" : "secondary"}
            aria-pressed={filter === key}
            key={key}
            onClick={() => setFilter(key)}
          >
            {label}
          </button>
        ))}
      </div>
      {!visible.length ? (
        <div className="feed-empty">
          <h2>Chưa có mục tiêu trong danh sách này</h2>
          <p>Tạo mục tiêu để bắt đầu theo dõi lộ trình của bạn.</p>
        </div>
      ) : (
        <div className="goals-list">
          {visible.map((goal) => (
            <article className="goal-card" key={goal.id}>
              <header>
                <div>
                  <span
                    className={`goal-status ${goal.status === "COMPLETED" ? "complete" : ""}`}
                  >
                    {goal.status === "COMPLETED"
                      ? "Đã hoàn thành"
                      : "Đang thực hiện"}
                  </span>
                  <h2>{goal.title}</h2>
                </div>
                <button
                  className="secondary"
                  type="button"
                  disabled={busy}
                  onClick={() => void remove(goal)}
                >
                  Xóa
                </button>
              </header>
              <div className="goal-facts">
                <div>
                  <small>Vị trí</small>
                  <p>{goal.targetRole}</p>
                </div>
                <div>
                  <small>Mức lương</small>
                  <p>{goal.targetSalary || "Chưa đặt"}</p>
                </div>
                <div>
                  <small>Công ty</small>
                  <p>{goal.targetCompany || "Chưa đặt"}</p>
                </div>
                <div>
                  <small>Thời hạn</small>
                  <p>
                    {goal.deadline
                      ? new Intl.DateTimeFormat("vi-VN", {
                          dateStyle: "medium",
                        }).format(
                          new Date(`${goal.deadline.slice(0, 10)}T00:00:00`),
                        )
                      : "Chưa đặt"}
                  </p>
                </div>
              </div>
              <div className="goal-progress-label">
                <span>
                  {goal.milestones.filter((item) => item.completed).length} /{" "}
                  {goal.milestones.length} cột mốc hoàn thành
                </span>
                <strong>{goal.progress}%</strong>
              </div>
              <progress
                max={100}
                value={goal.progress}
                aria-label={`Tiến độ ${goal.title}`}
              />
              <div className="goal-milestone-list">
                {goal.milestones.map((milestone) => (
                  <label
                    className={milestone.completed ? "milestone-done" : ""}
                    key={milestone.id}
                  >
                    <input
                      type="checkbox"
                      checked={milestone.completed}
                      disabled={busy}
                      onChange={(event) =>
                        void toggle(goal, milestone.id, event.target.checked)
                      }
                    />
                    <span>{milestone.title}</span>
                  </label>
                ))}
              </div>
              {goal.aiAdvice.length > 0 && (
                <details className="goal-advice">
                  <summary>Gợi ý cho mục tiêu này</summary>
                  <ul>
                    {goal.aiAdvice.map((advice, index) => (
                      <li key={index}>{advice}</li>
                    ))}
                  </ul>
                </details>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
