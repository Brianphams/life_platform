"use client";

import { useMemo, useState } from "react";
import {
  ArrowRight,
  BookmarkSimple,
  CheckCircle,
  Clock,
  GitBranch,
  Lightning,
  PresentationChart,
  WarningCircle,
} from "@phosphor-icons/react";

export type TreeNodeItem = {
  id: string;
  title: string;
  slideId: string;
  quizIndexes: number[];
};

export type TreeBranchItem = {
  id: string;
  title: string;
  children: TreeNodeItem[];
};

export type KnowledgeTreeData = {
  rootTitle: string;
  branches: TreeBranchItem[];
};

export type NodeProgressState = {
  nodeId: string;
  slideId: string | null;
  masteryScore: number;
  status: "UNSEEN" | "WEAK" | "REVIEWING" | "MASTERED";
  correctCount: number;
  wrongCount: number;
  streak: number;
  isBookmarked: boolean;
  userMilestoneNote: string | null;
  lastReviewedAt: string | null;
  nextReviewAt: string | null;
};

type Props = {
  tree: KnowledgeTreeData;
  nodeStates: Record<string, NodeProgressState>;
  busy?: boolean;
  onOpenSlide: (slideId: string) => void;
  onDrillNodes: (nodeIds: string[]) => void;
};

function statusLabel(st: NodeProgressState["status"]): string {
  if (st === "MASTERED") return "Vững";
  if (st === "WEAK") return "Điểm yếu";
  if (st === "REVIEWING") return "Đang ôn";
  return "Chưa học";
}

function formatReviewDue(nextReviewAt: string | null, status: NodeProgressState["status"]): string {
  if (status === "WEAK") return "Cần ôn ngay";
  if (!nextReviewAt) return "Chưa lên lịch";
  const diffMs = new Date(nextReviewAt).getTime() - Date.now();
  if (diffMs <= 0) return "Đến hạn ôn hôm nay";
  const days = Math.max(1, Math.ceil(diffMs / (24 * 60 * 60 * 1000)));
  return `Ôn lại sau ${days} ngày`;
}

export function KnowledgeTreeView({
  tree,
  nodeStates,
  busy = false,
  onOpenSlide,
  onDrillNodes,
}: Props) {
  const allNodes = useMemo(
    () => tree.branches.flatMap((b) => b.children),
    [tree],
  );

  const defaultSelected = useMemo(() => {
    const weak = allNodes.find((n) => nodeStates[n.id]?.status === "WEAK");
    return weak?.id || allNodes[0]?.id || "";
  }, [allNodes, nodeStates]);

  const [selectedId, setSelectedId] = useState<string>(defaultSelected);
  const activeNode = allNodes.find((n) => n.id === selectedId) || allNodes[0] || null;
  const activeState: NodeProgressState = activeNode
    ? nodeStates[activeNode.id] || {
        nodeId: activeNode.id,
        slideId: activeNode.slideId,
        masteryScore: 0,
        status: "UNSEEN",
        correctCount: 0,
        wrongCount: 0,
        streak: 0,
        isBookmarked: false,
        userMilestoneNote: null,
        lastReviewedAt: null,
        nextReviewAt: null,
      }
    : {
        nodeId: "",
        slideId: null,
        masteryScore: 0,
        status: "UNSEEN",
        correctCount: 0,
        wrongCount: 0,
        streak: 0,
        isBookmarked: false,
        userMilestoneNote: null,
        lastReviewedAt: null,
        nextReviewAt: null,
      };

  const summary = useMemo(() => {
    let weak = 0;
    let reviewing = 0;
    let mastered = 0;
    let totalScore = 0;
    const weakIds: string[] = [];
    for (const n of allNodes) {
      const st = nodeStates[n.id];
      const status = st?.status || "UNSEEN";
      if (status === "WEAK") {
        weak += 1;
        weakIds.push(n.id);
      } else if (status === "REVIEWING") {
        reviewing += 1;
      } else if (status === "MASTERED") {
        mastered += 1;
      }
      totalScore += Number(st?.masteryScore || 0);
    }
    const avg = allNodes.length > 0 ? Math.round(totalScore / allNodes.length) : 0;
    return { total: allNodes.length, weak, reviewing, mastered, avg, weakIds };
  }, [allNodes, nodeStates]);

  return (
    <div className="kt-wrap">
      <div className="kt-summary-bar">
        <div className="kt-summary-left">
          <div className="kt-root-title">
            <GitBranch size={18} weight="bold" />
            <span>{tree.rootTitle}</span>
          </div>
          <div className="kt-metrics-row">
            <span className="kt-metric is-mastered">Vững: {summary.mastered}</span>
            <span className="kt-metric is-reviewing">Đang ôn: {summary.reviewing}</span>
            <span className="kt-metric is-weak">Điểm yếu: {summary.weak}</span>
            <span className="kt-metric is-neutral">Thông thạo: {summary.avg}%</span>
          </div>
        </div>
        {summary.weakIds.length > 0 && (
          <button
            type="button"
            className="mock-primary-btn"
            disabled={busy}
            onClick={() => onDrillNodes(summary.weakIds)}
          >
            <Lightning size={15} weight="fill" /> Ôn ngay {summary.weakIds.length} mốc yếu
          </button>
        )}
      </div>

      <div className="kt-layout">
        {/* Visual Branching Knowledge Tree */}
        <div className="kt-tree-canvas" role="tree" aria-label="Cây kiến thức khóa học">
          <div className="kt-root-pill">
            <span>{tree.rootTitle}</span>
            <small>{summary.avg}%</small>
          </div>
          <div className="kt-branches">
            {tree.branches.map((branch) => (
              <div key={branch.id} className="kt-branch">
                <div className="kt-branch-head">{branch.title}</div>
                <div className="kt-children">
                  {branch.children.map((node) => {
                    const st = nodeStates[node.id];
                    const status = st?.status || "UNSEEN";
                    const score = Number(st?.masteryScore || 0);
                    const isSelected = activeNode?.id === node.id;
                    return (
                      <button
                        key={node.id}
                        type="button"
                        role="treeitem"
                        aria-selected={isSelected}
                        className={`kt-node is-${status.toLowerCase()} ${isSelected ? "is-selected" : ""}`}
                        onClick={() => setSelectedId(node.id)}
                      >
                        <span className={`kt-node-dot is-${status.toLowerCase()}`} />
                        <span className="kt-node-main">
                          <span className="kt-node-title">{node.title}</span>
                          <span className="kt-node-meta">
                            <span>{statusLabel(status)}</span>
                            {score > 0 && <span>· {score}%</span>}
                            {st?.isBookmarked && (
                              <BookmarkSimple size={12} weight="fill" />
                            )}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Selected Node Inspector */}
        {activeNode && (
          <aside className="kt-inspector" aria-label="Chi tiết mốc kiến thức">
            <div className="kt-inspector-head">
              <span className={`kt-status-pill is-${activeState.status.toLowerCase()}`}>
                {activeState.status === "MASTERED" && <CheckCircle size={13} weight="fill" />}
                {activeState.status === "WEAK" && <WarningCircle size={13} weight="fill" />}
                {statusLabel(activeState.status)}
              </span>
              <span className="kt-due-text">
                <Clock size={13} /> {formatReviewDue(activeState.nextReviewAt, activeState.status)}
              </span>
            </div>

            <h3>{activeNode.title}</h3>

            <div className="kt-progress-block">
              <div className="kt-progress-row">
                <span>Độ thông thạo</span>
                <span className="mono">{activeState.masteryScore}%</span>
              </div>
              <div className="kt-progress-track">
                <div
                  className={`kt-progress-fill is-${activeState.status.toLowerCase()}`}
                  style={{ width: `${Math.min(100, activeState.masteryScore)}%` }}
                />
              </div>
            </div>

            <div className="kt-stats-mini">
              <div>
                <span>Trả lời đúng</span>
                <strong className="mono">{activeState.correctCount}</strong>
              </div>
              <div>
                <span>Trả lời sai</span>
                <strong className="mono">{activeState.wrongCount}</strong>
              </div>
              <div>
                <span>Chuỗi vững</span>
                <strong className="mono">{activeState.streak}</strong>
              </div>
            </div>

            {activeState.userMilestoneNote && (
              <div className="kt-note-box">
                <span>Ghi chú mốc của bạn</span>
                <p>{activeState.userMilestoneNote}</p>
              </div>
            )}

            <div className="kt-inspector-actions">
              <button
                type="button"
                className="ciq-toggle-btn"
                onClick={() => onOpenSlide(activeNode.slideId)}
              >
                <PresentationChart size={15} /> Mở đúng Slide gốc <ArrowRight size={13} />
              </button>
              <button
                type="button"
                className="mock-primary-btn"
                disabled={busy}
                onClick={() => onDrillNodes([activeNode.id])}
              >
                <Lightning size={15} weight="fill" /> Luyện câu hỏi cho mốc này
              </button>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
