"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Bell,
  BellSlash,
  CheckCircle,
  Checks,
  FileText,
  Info,
  MagnifyingGlass,
  PaperPlaneRight,
  Plus,
  PushPin,
  SignOut,
  UserPlus,
  UsersThree,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";
import { UserStarBadge } from "./user-star-badge";

type Message = {
  id: string;
  senderId: string;
  content: string;
  sentAt: string;
};

type Participant = {
  userId: string;
  participantRole?: string;
  user: {
    id: string;
    username?: string | null;
    isVerified?: boolean;
    verificationStatus?: string;
    starTier?: string;
    profile?: {
      fullName?: string;
      headline?: string;
      avatarUrl?: string;
      publicSlug?: string;
    } | null;
  };
  online: boolean;
};

type Conversation = {
  id: string;
  type: string;
  title?: string | null;
  folder?: "INBOX" | "REQUEST" | "ARCHIVED";
  isPinned?: boolean;
  isMuted?: boolean;
  participantRole?: string;
  unreadCount?: number;
  lastMessageAt?: string | null;
  participants: Participant[];
  messages: Message[];
};

type SearchMessageHit = {
  id: string;
  conversationId: string;
  senderId: string;
  content: string;
  sentAt: string;
  senderName?: string;
  senderHandle?: string;
  conversationType?: string;
  conversationTitle?: string | null;
};

const searchable = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/g, "d")
    .toLocaleLowerCase("vi");

function highlightTerm(text: string, term: string) {
  const clean = term.trim();
  if (!clean) return text;
  const idx = text.toLowerCase().indexOf(clean.toLowerCase());
  if (idx < 0) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="msg-search-hl">{text.slice(idx, idx + clean.length)}</mark>
      {text.slice(idx + clean.length)}
    </>
  );
}

export function Messaging() {
  const [items, setItems] = useState<Conversation[]>([]);
  const [selected, setSelected] = useState<string>("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [userId, setUserId] = useState("");
  const [folderTab, setFolderTab] = useState<
    "ALL" | "UNREAD" | "REQUEST" | "GROUP" | "ARCHIVED"
  >("ALL");

  // Composer & New Chat / Create Group
  const [recipient, setRecipient] = useState("");
  const [content, setContent] = useState("");
  const [showNewChatInput, setShowNewChatInput] = useState(false);
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [groupTitle, setGroupTitle] = useState("");
  const [groupMembersInput, setGroupMembersInput] = useState("");
  const [showGroupDrawer, setShowGroupDrawer] = useState(false);
  const [showInfoPane, setShowInfoPane] = useState(true);
  const [renameGroupDraft, setRenameGroupDraft] = useState("");
  const [addMemberInput, setAddMemberInput] = useState("");
  const [groupModalError, setGroupModalError] = useState("");
  const [groupDrawerFeedback, setGroupDrawerFeedback] = useState<{
    tone: "ok" | "err";
    text: string;
  } | null>(null);

  // Text Search (Global sidebar + In-conversation)
  const [searchQuery, setSearchQuery] = useState("");
  const [globalTextHits, setGlobalTextHits] = useState<SearchMessageHit[]>([]);
  const [searchingGlobal, setSearchingGlobal] = useState(false);
  const [inChatSearchOpen, setInChatSearchOpen] = useState(false);
  const [inChatQuery, setInChatQuery] = useState("");
  const [inChatHitIdx, setInChatHitIdx] = useState(0);
  const [highlightedMsgId, setHighlightedMsgId] = useState("");

  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [toastMessage, setToastMessage] = useState("");
  const messagesScrollRef = useRef<HTMLDivElement | null>(null);

  function showToast(msg: string) {
    setToastMessage(msg);
    window.setTimeout(() => setToastMessage(""), 3500);
  }

  function closeMobileChat() {
    setSelected("");
    setError("");
    const url = new URL(window.location.href);
    if (url.searchParams.has("conversationId")) {
      url.searchParams.delete("conversationId");
      window.history.replaceState({}, "", url.pathname + url.search);
    }
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const query = params.get("conversationId");
    if (query) {
      setSelected(query);
      return;
    }
    const target = params.get("to") || params.get("user");
    if (!target) return;
    let cancelled = false;
    (async () => {
      try {
        const conversation = await accountRequest("messages/conversations", "POST", {
          participantIds: [target.trim()],
        });
        if (cancelled || !conversation?.id) return;
        const url = new URL(window.location.href);
        url.searchParams.delete("to");
        url.searchParams.delete("user");
        url.searchParams.set("conversationId", conversation.id);
        window.history.replaceState({}, "", url.pathname + url.search);
        setSelected(conversation.id);
        const msgs = await accountRequest(`messages/conversations/${conversation.id}`).catch(() => []);
        if (!cancelled) setMessages(Array.isArray(msgs) ? msgs : []);
      } catch (e) {
        if (!cancelled) {
          setError(
            e instanceof Error
              ? e.message
              : "Không thể mở cuộc trò chuyện với người dùng này.",
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const load = useCallback(async () => {
    try {
      const [conversations, me] = await Promise.all([
        accountRequest("messages/conversations?folder=ALL"),
        accountRequest("auth/me"),
      ]);
      setItems(Array.isArray(conversations) ? conversations : []);
      setUserId(me.id);
      if (selected) {
        const msgs = await accountRequest(`messages/conversations/${selected}`);
        setMessages(Array.isArray(msgs) ? msgs : []);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được tin nhắn.");
    }
  }, [selected]);

  useEffect(() => {
    load().catch(() => undefined);
    const timer = window.setInterval(
      () => load().catch(() => undefined),
      15000,
    );
    return () => window.clearInterval(timer);
  }, [load]);

  // Debounced full-text message search across all conversations
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setGlobalTextHits([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      setSearchingGlobal(true);
      try {
        const res = await accountRequest(
          `messages/search?q=${encodeURIComponent(q)}`,
        );
        setGlobalTextHits(Array.isArray(res?.items) ? res.items : []);
      } catch {
        setGlobalTextHits([]);
      } finally {
        setSearchingGlobal(false);
      }
    }, 240);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    if (highlightedMsgId) {
      const el = document.getElementById(`msg-bubble-${highlightedMsgId}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
    }
    const el = messagesScrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [selected, messages.length, highlightedMsgId]);

  const getConversationName = useCallback(
    (c: Conversation) => {
      if (c.type === "GROUP") {
        return c.title || `Nhóm chat (${c.participants.length})`;
      }
      const other =
        c.participants.find((p) => p.userId !== userId) || c.participants[0];
      return (
        other?.user?.profile?.fullName ||
        (other?.user?.username ? `@${other.user.username}` : "") ||
        "Thành viên Life"
      );
    },
    [userId],
  );

  const getOtherParticipant = useCallback(
    (c: Conversation) =>
      c.participants.find((p) => p.userId !== userId) || c.participants[0],
    [userId],
  );

  async function selectConversation(id: string, focusMessageId = "") {
    setSelected(id);
    setHighlightedMsgId(focusMessageId);
    setShowGroupDrawer(false);
    setInChatSearchOpen(false);
    setInChatQuery("");
    setError("");
    try {
      await accountRequest(`messages/conversations/${id}/read`, "PATCH").catch(
        () => undefined,
      );
      const msgs = await accountRequest(`messages/conversations/${id}`);
      if (Array.isArray(msgs)) setMessages(msgs);
      const conv = items.find((c) => c.id === id);
      if (conv?.type === "GROUP") setRenameGroupDraft(conv.title || "");
      await load();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Không tải được cuộc trò chuyện.",
      );
    }
  }

  async function createDirectChat(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!recipient.trim()) return;
    setBusy(true);
    setError("");
    try {
      const conversation = await accountRequest(
        "messages/conversations",
        "POST",
        { participantIds: [recipient.trim()] },
      );
      setRecipient("");
      setShowNewChatInput(false);
      await load();
      await selectConversation(conversation.id);
      showToast("Đã mở cuộc trò chuyện mới!");
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Không mở được cuộc trò chuyện.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function createGroupChat(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const members = groupMembersInput
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!groupTitle.trim() || members.length < 1) {
      setGroupModalError("Nhập tên nhóm và ít nhất 1 thành viên (@handle hoặc email).");
      return;
    }
    setBusy(true);
    setGroupModalError("");
    setError("");
    try {
      const created = await accountRequest("messages/conversations", "POST", {
        type: "GROUP",
        title: groupTitle.trim(),
        participantIds: members,
      });
      setGroupTitle("");
      setGroupMembersInput("");
      setGroupModalError("");
      setShowGroupModal(false);
      setFolderTab("GROUP");
      await load();
      await selectConversation(created.id);
      showToast(`Đã tạo nhóm "${created.title || groupTitle.trim()}"!`);
    } catch (e) {
      setGroupModalError(
        e instanceof Error ? e.message : "Không thể tạo nhóm trò chuyện.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function updateConvState(
    convId: string,
    patch: Record<string, unknown>,
    toast: string,
    inlineInDrawer = false,
  ): Promise<boolean> {
    setBusy(true);
    setError("");
    if (inlineInDrawer) setGroupDrawerFeedback(null);
    try {
      await accountRequest(`messages/conversations/${convId}/state`, "PATCH", patch);
      if (patch.leaveGroup) {
        setSelected("");
        setShowGroupDrawer(false);
      }
      await load();
      if (inlineInDrawer) {
        setGroupDrawerFeedback({ tone: "ok", text: toast });
      } else {
        showToast(toast);
      }
      return true;
    } catch (e) {
      const msg =
        e instanceof Error ? e.message : "Không thể cập nhật trạng thái hội thoại.";
      if (inlineInDrawer) {
        setGroupDrawerFeedback({ tone: "err", text: msg });
      } else {
        setError(msg);
      }
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function send(event?: FormEvent) {
    if (event) event.preventDefault();
    if (busy || !selected || !content.trim()) return;
    const msgText = content.trim();
    setContent("");
    setBusy(true);
    setError("");
    setHighlightedMsgId("");

    const optimistic: Message = {
      id: `msg-${Date.now()}`,
      senderId: userId,
      content: msgText,
      sentAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);
    try {
      await accountRequest("messages", "POST", {
        conversationId: selected,
        content: msgText,
      });
      await load();
    } catch (e) {
      setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
      setContent(msgText);
      setError(
        e instanceof Error ? e.message : "Tin nhắn chưa được gửi. Hãy thử lại.",
      );
    } finally {
      setBusy(false);
    }
  }

  const activeConv = items.find((c) => c.id === selected) || null;

  const counts = useMemo(
    () => ({
      all: items.filter((c) => c.folder !== "ARCHIVED" && c.folder !== "REQUEST").length,
      unread: items.filter((c) => (c.unreadCount || 0) > 0 && c.folder !== "ARCHIVED").length,
      request: items.filter((c) => c.folder === "REQUEST").length,
      group: items.filter((c) => c.type === "GROUP" && c.folder !== "ARCHIVED").length,
      archived: items.filter((c) => c.folder === "ARCHIVED").length,
    }),
    [items],
  );

  const visibleConversations = useMemo(() => {
    const q = searchable(searchQuery.trim());
    return items.filter((c) => {
      if (folderTab === "ALL" && (c.folder === "ARCHIVED" || c.folder === "REQUEST")) {
        return false;
      }
      if (folderTab === "UNREAD" && ((c.unreadCount || 0) === 0 || c.folder === "ARCHIVED")) {
        return false;
      }
      if (folderTab === "REQUEST" && c.folder !== "REQUEST") return false;
      if (folderTab === "GROUP" && (c.type !== "GROUP" || c.folder === "ARCHIVED")) {
        return false;
      }
      if (folderTab === "ARCHIVED" && c.folder !== "ARCHIVED") return false;
      if (!q) return true;
      const name = searchable(getConversationName(c));
      const last = searchable(c.messages[0]?.content || "");
      return name.includes(q) || last.includes(q);
    });
  }, [items, folderTab, searchQuery, getConversationName]);

  // In-conversation matching message IDs
  const inChatMatches = useMemo(() => {
    const q = inChatQuery.trim().toLowerCase();
    if (!q) return [];
    return messages.filter((m) => m.content.toLowerCase().includes(q));
  }, [messages, inChatQuery]);

  function jumpInChatMatch(delta: number) {
    if (!inChatMatches.length) return;
    const nextIdx =
      (inChatHitIdx + delta + inChatMatches.length) % inChatMatches.length;
    setInChatHitIdx(nextIdx);
    setHighlightedMsgId(inChatMatches[nextIdx].id);
  }

  const activePeer = activeConv ? getOtherParticipant(activeConv) : null;
  const activePeerSlug =
    activePeer?.user?.profile?.publicSlug || activePeer?.user?.username || "";
  const sharedLinks = useMemo(() => {
    const out: { id: string; label: string; href: string }[] = [];
    for (const m of messages) {
      const matches = m.content.match(/(?:https?:\/\/[^\s]+|\/jobs\/[a-z0-9-]+|\/api\/v1\/files\/[^\s]+)/gi);
      if (matches) {
        for (const u of matches) {
          out.push({
            id: `${m.id}-${out.length}`,
            label: u.split("/").filter(Boolean).slice(-1)[0] || u,
            href: u,
          });
        }
      }
    }
    return out.slice(-5).reverse();
  }, [messages]);

  const QUICK_REPLIES = [
    "Mình đã gửi CV đính kèm",
    "Hẹn gặp anh/chị ngày mai!",
    "Cảm ơn rất nhiều!",
  ];

  return (
    <div className="st-msg-shell">
      {(toastMessage || error) && (
        <div className="msg-floating-alerts" aria-live="polite">
          {toastMessage && (
            <div role="status" className="msg-toast is-ok">
              <CheckCircle size={17} weight="fill" />
              <span>{toastMessage}</span>
              <button
                type="button"
                className="msg-toast-close"
                aria-label="Đóng thông báo"
                onClick={() => setToastMessage("")}
              >
                <X size={14} />
              </button>
            </div>
          )}
          {error && (
            <div role="alert" className="msg-toast is-err">
              <WarningCircle size={17} weight="fill" />
              <span>{error}</span>
              <button
                type="button"
                className="msg-toast-close"
                aria-label="Đóng cảnh báo"
                onClick={() => setError("")}
              >
                <X size={14} />
              </button>
            </div>
          )}
        </div>
      )}

      <div
        className={`st-msg-board ${selected ? "mobile-thread-open" : ""} ${
          !showInfoPane || !activeConv ? "no-info" : ""
        }`}
      >
        {/* LEFT PANE (4 cols) — Conversation List */}
        <aside aria-label="Danh sách hội thoại" className="st-msg-pane st-msg-pane-left">
          <div
            style={{
              padding: "14px 16px",
              borderBottom: "1px solid var(--st-line)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <h1 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: "var(--st-ink)" }}>
                Tin nhắn
              </h1>
              {counts.unread > 0 && (
                <span className="st-pill st-pill-emerald st-tabular">
                  {counts.unread} mới
                </span>
              )}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <button
                type="button"
                className="st-btn st-btn-secondary"
                style={{ width: 36, height: 36, padding: 0 }}
                title="Tạo nhóm trò chuyện mới"
                aria-label="Tạo nhóm trò chuyện mới"
                onClick={() => {
                  setGroupModalError("");
                  setShowGroupModal(true);
                }}
              >
                <UsersThree size={18} />
              </button>
              <button
                type="button"
                className="st-btn st-btn-primary"
                style={{ width: 36, height: 36, padding: 0 }}
                title="Soạn tin nhắn 1-1 mới"
                aria-label="Soạn tin nhắn mới"
                onClick={() => setShowNewChatInput((v) => !v)}
              >
                <Plus size={18} weight="bold" />
              </button>
            </div>
          </div>

          {showNewChatInput && (
            <form
              className="msg-new-form"
              onSubmit={createDirectChat}
              style={{ padding: "10px 14px", borderBottom: "1px solid var(--st-line)" }}
            >
              <input
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                placeholder="Nhập @handle, email hoặc ID người nhận…"
                required
              />
              <button type="submit" className="st-btn st-btn-primary" style={{ padding: "7px 14px" }} disabled={busy}>
                Mở
              </button>
            </form>
          )}

          {/* Search + Filter Pills */}
          <div
            style={{
              padding: "12px 14px",
              borderBottom: "1px solid var(--st-line)",
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "8px 12px",
                borderRadius: 9999,
                background: "var(--st-muted)",
                border: "1px solid var(--st-line)",
              }}
            >
              <MagnifyingGlass size={16} style={{ color: "var(--st-ink-2)", flexShrink: 0 }} />
              <input
                type="search"
                aria-label="Tìm kiếm hội thoại hoặc văn bản tin nhắn"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm tên, nhóm hoặc nội dung..."
                style={{
                  width: "100%",
                  border: 0,
                  background: "transparent",
                  padding: 0,
                  fontSize: 13,
                  color: "var(--st-ink)",
                  outline: "none",
                }}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="msg-clear-btn"
                  aria-label="Xóa tìm kiếm"
                  onClick={() => setSearchQuery("")}
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <div
              style={{ display: "flex", alignItems: "center", gap: 6, overflowX: "auto" }}
              role="tablist"
              aria-label="Ngăn tin nhắn"
            >
              {(
                [
                  ["ALL", `Tất cả`],
                  ["UNREAD", `Chưa đọc (${counts.unread})`],
                  ["REQUEST", `Tin nhắn chờ${counts.request ? ` (${counts.request})` : ""}`],
                  ["GROUP", `Nhóm`],
                  ["ARCHIVED", `Lưu trữ`],
                ] as const
              ).map(([key, lbl]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={folderTab === key}
                  className={
                    folderTab === key ? "st-btn st-btn-primary st-tabular" : "st-btn st-btn-secondary st-tabular"
                  }
                  style={{ padding: "5px 11px", fontSize: 12 }}
                  onClick={() => setFolderTab(key)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {/* Full-Text Message Search Hits */}
          {searchQuery.trim().length >= 2 && (
            <div className="msg-text-hits-box">
              <div className="msg-text-hits-head">
                <strong>
                  Tra cứu văn bản tin nhắn ({searchingGlobal ? "…" : globalTextHits.length})
                </strong>
              </div>
              {globalTextHits.length === 0 && !searchingGlobal ? (
                <p className="msg-empty-sub">Không có tin nhắn nào khớp “{searchQuery.trim()}”.</p>
              ) : (
                globalTextHits.slice(0, 8).map((hit) => (
                  <button
                    key={hit.id}
                    type="button"
                    className="msg-hit-item"
                    onClick={() => void selectConversation(hit.conversationId, hit.id)}
                  >
                    <div className="msg-hit-top">
                      <strong>
                        {hit.conversationTitle || hit.senderName || hit.senderHandle || "Hội thoại"}
                      </strong>
                      <small>{new Date(hit.sentAt).toLocaleDateString("vi-VN")}</small>
                    </div>
                    <p>{highlightTerm(hit.content.slice(0, 120), searchQuery)}</p>
                  </button>
                ))
              )}
            </div>
          )}

          {/* Conversation List */}
          <div style={{ flex: 1, overflowY: "auto" }}>
            {visibleConversations.length === 0 ? (
              <p className="msg-empty-sub" style={{ padding: "28px 14px", textAlign: "center" }}>
                {folderTab === "REQUEST"
                  ? "Không có tin nhắn chờ từ người lạ."
                  : folderTab === "ARCHIVED"
                    ? "Chưa có hội thoại nào được lưu trữ."
                    : folderTab === "GROUP"
                      ? "Bạn chưa tham gia nhóm trò chuyện nào. Bấm nút Tạo nhóm để bắt đầu."
                      : "Chưa có cuộc trò chuyện phù hợp."}
              </p>
            ) : (
              visibleConversations.map((c) => {
                const name = getConversationName(c);
                const other = getOtherParticipant(c);
                const last = c.messages[0];
                const active = selected === c.id;
                const subtitle =
                  c.type === "GROUP"
                    ? `Nhóm · ${c.participants.length} thành viên`
                    : other?.user?.profile?.headline || "Thành viên HMB Life";
                return (
                  <button
                    key={c.id}
                    type="button"
                    className={`st-msg-conv-item ${active ? "active" : ""}`}
                    onClick={() => void selectConversation(c.id)}
                  >
                    <div style={{ position: "relative", flexShrink: 0 }}>
                      <div
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: 9999,
                          background:
                            c.type === "GROUP"
                              ? "var(--st-rose-soft)"
                              : active
                                ? "var(--st-emerald)"
                                : "var(--st-sky-ink)",
                          color: c.type === "GROUP" ? "var(--st-rose-ink)" : "#ffffff",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontWeight: 700,
                          fontSize: 14,
                        }}
                      >
                        {c.type === "GROUP" ? (
                          <UsersThree size={20} weight="fill" />
                        ) : (
                          name.slice(0, 2).toUpperCase()
                        )}
                      </div>
                      {c.type !== "GROUP" && other?.online && (
                        <span
                          style={{
                            position: "absolute",
                            bottom: 0,
                            right: 0,
                            width: 11,
                            height: 11,
                            borderRadius: 9999,
                            background: "var(--st-stage-active)",
                            border: "2px solid var(--st-card)",
                          }}
                          aria-hidden="true"
                        />
                      )}
                    </div>

                    <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            fontSize: 14,
                            fontWeight: 700,
                            color: "var(--st-ink)",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {c.isPinned && <PushPin size={12} weight="fill" style={{ color: "var(--st-emerald)", flexShrink: 0 }} />}
                          <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{name}</span>
                          {c.type !== "GROUP" && (
                            <UserStarBadge
                              starTier={other?.user?.starTier}
                              isVerified={other?.user?.isVerified}
                              size={13}
                            />
                          )}
                        </span>
                        <span className="st-tabular" style={{ fontSize: 11, fontWeight: 600, color: (c.unreadCount || 0) > 0 ? "var(--st-emerald)" : "var(--st-ink-2)", flexShrink: 0 }}>
                          {last
                            ? new Date(last.sentAt).toLocaleTimeString("vi-VN", {
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                            : ""}
                        </span>
                      </div>
                      <span style={{ fontSize: 12, fontWeight: 600, color: active ? "var(--st-emerald)" : "var(--st-ink-2)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {subtitle}
                      </span>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                        <span
                          style={{
                            fontSize: 13,
                            color: (c.unreadCount || 0) > 0 ? "var(--st-ink)" : "var(--st-ink-2)",
                            fontWeight: (c.unreadCount || 0) > 0 ? 600 : 400,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {last ? last.content : "Chưa có tin nhắn"}
                        </span>
                        {(c.unreadCount || 0) > 0 && (
                          <span
                            className="st-tabular"
                            style={{
                              minWidth: 20,
                              height: 20,
                              padding: "0 6px",
                              borderRadius: 9999,
                              background: "var(--st-emerald)",
                              color: "var(--st-on-emerald)",
                              fontSize: 11,
                              fontWeight: 700,
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              flexShrink: 0,
                            }}
                          >
                            {c.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* CENTER PANE (5 cols) — Active Chat Window */}
        <section aria-label="Cuộc trò chuyện đang mở" className="st-msg-pane st-msg-pane-center">
          {!activeConv ? (
            <div className="msg-chat-empty" style={{ margin: "auto", padding: 36, textAlign: "center" }}>
              <UsersThree size={42} weight="duotone" style={{ color: "var(--st-emerald)" }} />
              <h2 style={{ margin: "10px 0 6px", fontSize: 18, color: "var(--st-ink)" }}>
                Chọn cuộc trò chuyện để bắt đầu
              </h2>
              <p style={{ margin: 0, fontSize: 13, color: "var(--st-ink-2)" }}>
                Hỗ trợ phân ngăn Tin nhắn chờ, Tạo nhóm trao đổi, Ghim/Lưu trữ và Tra cứu nhanh văn bản tin nhắn.
              </p>
            </div>
          ) : (
            <>
              {/* Thread Header */}
              <header
                style={{
                  padding: "12px 18px",
                  background: "var(--st-card)",
                  borderBottom: "1px solid var(--st-line)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 11, minWidth: 0 }}>
                  <button
                    type="button"
                    className="st-btn st-btn-secondary msg-mobile-back"
                    style={{ padding: "5px 10px" }}
                    onClick={closeMobileChat}
                  >
                    ←
                  </button>
                  <div style={{ position: "relative", flexShrink: 0 }}>
                    <div
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 9999,
                        background: "var(--st-emerald)",
                        color: "var(--st-on-emerald)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontWeight: 700,
                        fontSize: 14,
                      }}
                    >
                      {activeConv.type === "GROUP" ? (
                        <UsersThree size={19} weight="fill" />
                      ) : (
                        getConversationName(activeConv).slice(0, 2).toUpperCase()
                      )}
                    </div>
                    {activeConv.type !== "GROUP" && activePeer?.online && (
                      <span
                        style={{
                          position: "absolute",
                          bottom: 0,
                          right: 0,
                          width: 10,
                          height: 10,
                          borderRadius: 9999,
                          background: "var(--st-stage-active)",
                          border: "2px solid var(--st-card)",
                        }}
                      />
                    )}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                    <strong
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        fontSize: 15,
                        color: "var(--st-ink)",
                      }}
                    >
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {getConversationName(activeConv)}
                      </span>
                      {activeConv.type !== "GROUP" && (
                        <UserStarBadge
                          starTier={activePeer?.user?.starTier}
                          isVerified={activePeer?.user?.isVerified}
                          size={14}
                        />
                      )}
                    </strong>
                    <small style={{ fontSize: 12, color: activePeer?.online ? "var(--st-emerald)" : "var(--st-ink-2)", fontWeight: 600 }}>
                      {activeConv.type === "GROUP"
                        ? `${activeConv.participants.length} thành viên`
                        : activePeer?.online
                          ? `Đang hoạt động · ${activePeer?.user?.profile?.headline || "HMB Life"}`
                          : activePeer?.user?.profile?.headline || "Thành viên HMB Life"}
                    </small>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
                  <button
                    type="button"
                    className={`adm-icon-btn ${inChatSearchOpen ? "is-active" : ""}`}
                    title="Tìm văn bản trong cuộc trò chuyện này"
                    aria-label="Tìm tin nhắn trong hội thoại"
                    onClick={() => {
                      setInChatSearchOpen((v) => !v);
                      setInChatQuery("");
                      setHighlightedMsgId("");
                    }}
                  >
                    <MagnifyingGlass size={17} />
                  </button>
                  {activeConv.type === "GROUP" && (
                    <button
                      type="button"
                      className={`st-btn ${showGroupDrawer ? "st-btn-primary" : "st-btn-secondary"}`}
                      style={{ padding: "5px 11px", fontSize: 12 }}
                      onClick={() => {
                        setRenameGroupDraft(activeConv.title || "");
                        setShowGroupDrawer((v) => !v);
                      }}
                    >
                      <UsersThree size={15} /> Nhóm
                    </button>
                  )}
                  <button
                    type="button"
                    className="adm-icon-btn"
                    style={
                      showInfoPane
                        ? { background: "var(--st-emerald-soft)", color: "var(--st-emerald)" }
                        : undefined
                    }
                    title="Thông tin hội thoại"
                    aria-label="Thông tin hội thoại"
                    onClick={() => setShowInfoPane((v) => !v)}
                  >
                    <Info size={18} />
                  </button>
                </div>
              </header>

              {/* In-Chat Text Search Bar */}
              {inChatSearchOpen && (
                <div className="msg-inchat-search">
                  <MagnifyingGlass size={14} />
                  <input
                    autoFocus
                    value={inChatQuery}
                    onChange={(e) => {
                      setInChatQuery(e.target.value);
                      setInChatHitIdx(0);
                      const first = messages.find((m) =>
                        m.content.toLowerCase().includes(e.target.value.trim().toLowerCase()),
                      );
                      setHighlightedMsgId(first?.id || "");
                    }}
                    placeholder="Tra văn bản trong cuộc trò chuyện này…"
                  />
                  <span className="st-mono" style={{ fontSize: 12, color: "var(--st-ink-2)" }}>
                    {inChatMatches.length > 0
                      ? `${inChatHitIdx + 1}/${inChatMatches.length}`
                      : "0 kết quả"}
                  </span>
                  <button
                    type="button"
                    className="adm-icon-btn"
                    disabled={!inChatMatches.length}
                    onClick={() => jumpInChatMatch(-1)}
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    type="button"
                    className="adm-icon-btn"
                    disabled={!inChatMatches.length}
                    onClick={() => jumpInChatMatch(1)}
                  >
                    <ArrowDown size={13} />
                  </button>
                </div>
              )}

              {/* Message Request Banner */}
              {activeConv.folder === "REQUEST" && (
                <div className="msg-request-banner" role="region" aria-label="Tin nhắn chờ">
                  <div>
                    <strong>Tin nhắn chờ từ người chưa kết nối</strong>
                    <p>Chấp nhận để chuyển sang Hộp thư chính hoặc Lưu trữ nếu bạn không muốn tiếp tục.</p>
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      type="button"
                      className="st-btn st-btn-primary"
                      style={{ padding: "6px 14px" }}
                      disabled={busy}
                      onClick={() =>
                        void updateConvState(
                          activeConv.id,
                          { folder: "INBOX" },
                          "Đã chấp nhận tin nhắn chờ vào Hộp thư chính.",
                        )
                      }
                    >
                      Chấp nhận
                    </button>
                    <button
                      type="button"
                      className="st-btn st-btn-secondary"
                      style={{ padding: "6px 14px" }}
                      disabled={busy}
                      onClick={() =>
                        void updateConvState(
                          activeConv.id,
                          { folder: "ARCHIVED" },
                          "Đã chuyển vào Lưu trữ.",
                        )
                      }
                    >
                      Lưu trữ
                    </button>
                  </div>
                </div>
              )}

              {/* Group Info Management Strip */}
              {showGroupDrawer && activeConv.type === "GROUP" && (
                <div className="msg-group-drawer">
                  <div className="msg-group-row">
                    <input
                      value={renameGroupDraft}
                      onChange={(e) => setRenameGroupDraft(e.target.value)}
                      placeholder="Đổi tên nhóm…"
                    />
                    <button
                      type="button"
                      className="adm-btn adm-btn-ghost"
                      disabled={busy || renameGroupDraft.trim().length < 2}
                      onClick={() =>
                        void updateConvState(
                          activeConv.id,
                          { title: renameGroupDraft.trim() },
                          "Đã đổi tên nhóm.",
                        )
                      }
                    >
                      Đổi tên
                    </button>
                    <input
                      value={addMemberInput}
                      onChange={(e) => setAddMemberInput(e.target.value)}
                      placeholder="Thêm @handle hoặc email…"
                    />
                    <button
                      type="button"
                      className="adm-btn adm-btn-primary"
                      disabled={busy || !addMemberInput.trim()}
                      onClick={async () => {
                        const target = addMemberInput.trim();
                        const ok = await updateConvState(
                          activeConv.id,
                          { addParticipantIds: [target] },
                          `Đã thêm "${target}" vào nhóm.`,
                          true,
                        );
                        if (ok) setAddMemberInput("");
                      }}
                    >
                      <UserPlus size={14} /> Thêm
                    </button>
                    <button
                      type="button"
                      className="adm-btn adm-btn-danger-outline"
                      disabled={busy}
                      onClick={() =>
                        void updateConvState(
                          activeConv.id,
                          { leaveGroup: true },
                          "Bạn đã rời khỏi nhóm.",
                        )
                      }
                    >
                      <SignOut size={14} /> Rời nhóm
                    </button>
                  </div>
                  {groupDrawerFeedback && (
                    <div
                      role={groupDrawerFeedback.tone === "err" ? "alert" : "status"}
                      className={`msg-inline-notice is-${groupDrawerFeedback.tone}`}
                    >
                      {groupDrawerFeedback.tone === "err" ? (
                        <WarningCircle size={15} weight="fill" />
                      ) : (
                        <CheckCircle size={15} weight="fill" />
                      )}
                      <span>{groupDrawerFeedback.text}</span>
                      <button
                        type="button"
                        className="msg-toast-close"
                        aria-label="Đóng"
                        onClick={() => setGroupDrawerFeedback(null)}
                      >
                        <X size={13} />
                      </button>
                    </div>
                  )}
                  <div className="msg-group-members">
                    {activeConv.participants.map((p) => (
                      <span key={p.userId} className="st-pill st-pill-muted">
                        {p.user?.profile?.fullName || p.user?.username || "Thành viên"}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Message Stream */}
              <div
                ref={messagesScrollRef}
                style={{
                  flex: 1,
                  padding: "18px 20px",
                  overflowY: "auto",
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                }}
              >
                {messages.map((m) => {
                  const mine = m.senderId === userId;
                  const sender = activeConv.participants.find((p) => p.userId === m.senderId);
                  const senderName =
                    sender?.user?.profile?.fullName || sender?.user?.username || "Thành viên";
                  const isFocused = highlightedMsgId === m.id;
                  return (
                    <div
                      key={m.id}
                      id={`msg-bubble-${m.id}`}
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        alignItems: mine ? "flex-end" : "flex-start",
                        gap: 4,
                        maxWidth: "85%",
                        alignSelf: mine ? "flex-end" : "flex-start",
                        outline: isFocused ? "2px solid var(--st-amber)" : "none",
                        borderRadius: 12,
                      }}
                    >
                      {!mine && activeConv.type === "GROUP" && (
                        <small style={{ fontSize: 11, fontWeight: 600, color: "var(--st-ink-2)", paddingLeft: 4 }}>
                          {senderName}
                        </small>
                      )}
                      <div className={mine ? "st-msg-bubble-out" : "st-msg-bubble-in"}>
                        {highlightTerm(m.content, inChatQuery || searchQuery)}
                      </div>
                      <div
                        className="st-tabular"
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                          fontSize: 11,
                          color: "var(--st-ink-2)",
                          paddingInline: 4,
                        }}
                      >
                        <span>
                          {new Date(m.sentAt).toLocaleTimeString("vi-VN", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                        {mine && <Checks size={13} style={{ color: "var(--st-emerald)" }} />}
                      </div>
                    </div>
                  );
                })}
                {messages.length === 0 && (
                  <p className="msg-empty-sub" style={{ textAlign: "center", marginTop: 40 }}>
                    Hãy gửi tin nhắn đầu tiên để bắt đầu cuộc trò chuyện.
                  </p>
                )}
              </div>

              {/* Quick Replies + Composer */}
              <div
                style={{
                  padding: "10px 14px 12px",
                  background: "var(--st-card)",
                  borderTop: "1px solid var(--st-line)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                <div className="st-quick-replies">
                  {QUICK_REPLIES.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      className="st-quick-reply-chip"
                      onClick={() => setContent(chip)}
                    >
                      {chip}
                    </button>
                  ))}
                </div>
                <form
                  onSubmit={send}
                  style={{ display: "flex", alignItems: "center", gap: 8 }}
                >
                  <input
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="Nhập tin nhắn… (Enter để gửi)"
                    maxLength={5000}
                    style={{
                      flex: 1,
                      padding: "10px 16px",
                      borderRadius: 9999,
                      border: "1px solid var(--st-line)",
                      background: "var(--st-muted)",
                      color: "var(--st-ink)",
                      fontSize: 14,
                    }}
                  />
                  <button
                    type="submit"
                    className="st-btn st-btn-primary"
                    style={{ width: 40, height: 40, padding: 0, flexShrink: 0 }}
                    aria-label="Gửi tin nhắn"
                    disabled={busy || !content.trim()}
                  >
                    <PaperPlaneRight size={18} weight="fill" />
                  </button>
                </form>
              </div>
            </>
          )}
        </section>

        {/* RIGHT PANE (3 cols) — Profile Context, Quick Thread Actions & Shared Docs */}
        {showInfoPane && activeConv && (
          <aside aria-label="Chi tiết người liên hệ" className="st-msg-pane st-msg-pane-right">
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                textAlign: "center",
                gap: 8,
                paddingBottom: 16,
                borderBottom: "1px solid var(--st-line)",
              }}
            >
              <div
                style={{
                  width: 60,
                  height: 60,
                  borderRadius: 9999,
                  background: "var(--st-emerald)",
                  color: "var(--st-on-emerald)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 20,
                  fontWeight: 700,
                }}
              >
                {activeConv.type === "GROUP" ? (
                  <UsersThree size={26} weight="fill" />
                ) : (
                  getConversationName(activeConv).slice(0, 2).toUpperCase()
                )}
              </div>
              <div>
                <h3
                  style={{
                    margin: 0,
                    fontSize: 15,
                    fontWeight: 700,
                    color: "var(--st-ink)",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  {getConversationName(activeConv)}
                  {activeConv.type !== "GROUP" && (
                    <UserStarBadge
                      starTier={activePeer?.user?.starTier}
                      isVerified={activePeer?.user?.isVerified}
                      size={14}
                    />
                  )}
                </h3>
                <p style={{ margin: "3px 0 0", fontSize: 12, color: "var(--st-ink-2)" }}>
                  {activeConv.type === "GROUP"
                    ? `Nhóm · ${activeConv.participants.length} thành viên`
                    : activePeer?.user?.profile?.headline || "Thành viên HMB Life"}
                </p>
              </div>
              {activeConv.type !== "GROUP" && activePeerSlug && (
                <Link
                  href={`/u/${encodeURIComponent(activePeerSlug)}`}
                  className="st-btn st-btn-secondary"
                  style={{ padding: "6px 14px", fontSize: 12 }}
                >
                  Xem hồ sơ đầy đủ
                </Link>
              )}
            </div>

            {/* 3 Quick Thread Actions: Mute, Pin, Archive */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(3, 1fr)",
                gap: 6,
                paddingBottom: 16,
                borderBottom: "1px solid var(--st-line)",
              }}
            >
              <button
                type="button"
                className="st-btn st-btn-secondary"
                style={{ flexDirection: "column", padding: "8px 4px", borderRadius: 12, fontSize: 11, gap: 4 }}
                onClick={() =>
                  void updateConvState(
                    activeConv.id,
                    { isMuted: !activeConv.isMuted },
                    activeConv.isMuted ? "Đã bật lại thông báo." : "Đã tắt thông báo hội thoại.",
                  )
                }
              >
                {activeConv.isMuted ? <BellSlash size={17} /> : <Bell size={17} />}
                <span>{activeConv.isMuted ? "Bật tiếng" : "Tắt tiếng"}</span>
              </button>
              <button
                type="button"
                className="st-btn st-btn-secondary"
                style={{ flexDirection: "column", padding: "8px 4px", borderRadius: 12, fontSize: 11, gap: 4 }}
                onClick={() =>
                  void updateConvState(
                    activeConv.id,
                    { isPinned: !activeConv.isPinned },
                    activeConv.isPinned ? "Đã bỏ ghim." : "Đã ghim hội thoại.",
                  )
                }
              >
                <PushPin size={17} weight={activeConv.isPinned ? "fill" : "regular"} />
                <span>{activeConv.isPinned ? "Bỏ ghim" : "Ghim"}</span>
              </button>
              <button
                type="button"
                className="st-btn st-btn-secondary"
                style={{ flexDirection: "column", padding: "8px 4px", borderRadius: 12, fontSize: 11, gap: 4 }}
                onClick={() =>
                  void updateConvState(
                    activeConv.id,
                    { folder: activeConv.folder === "ARCHIVED" ? "INBOX" : "ARCHIVED" },
                    activeConv.folder === "ARCHIVED" ? "Đã khôi phục hội thoại." : "Đã lưu trữ hội thoại.",
                  )
                }
              >
                <Archive size={17} />
                <span>{activeConv.folder === "ARCHIVED" ? "Khôi phục" : "Lưu trữ"}</span>
              </button>
            </div>

            {/* Shared Files / Links or Group Members */}
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.05em", color: "var(--st-ink-2)" }}>
                {activeConv.type === "GROUP" ? "THÀNH VIÊN NHÓM" : "TỆP & LIÊN KẾT ĐÃ CHIA SẺ"}
              </span>
              {activeConv.type === "GROUP" ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {activeConv.participants.slice(0, 12).map((p) => (
                    <div
                      key={p.userId}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        padding: "6px 8px",
                        borderRadius: 10,
                        background: "var(--st-canvas)",
                      }}
                    >
                      <span style={{ fontSize: 13, fontWeight: 600, color: "var(--st-ink)" }}>
                        {p.user?.profile?.fullName || p.user?.username || "Thành viên"}
                      </span>
                    </div>
                  ))}
                </div>
              ) : sharedLinks.length > 0 ? (
                sharedLinks.map((item) => (
                  <a
                    key={item.id}
                    href={item.href}
                    target={item.href.startsWith("http") ? "_blank" : undefined}
                    rel="noreferrer"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      padding: "9px 10px",
                      borderRadius: 10,
                      background: "var(--st-canvas)",
                      border: "1px solid var(--st-line)",
                      textDecoration: "none",
                      color: "var(--st-ink)",
                    }}
                  >
                    <span className="st-kpi-icon sky" style={{ width: 30, height: 30 }}>
                      <FileText size={16} />
                    </span>
                    <span style={{ fontSize: 12, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {item.label}
                    </span>
                  </a>
                ))
              ) : (
                <p style={{ margin: 0, fontSize: 12, color: "var(--st-ink-2)" }}>
                  Chưa có liên kết việc làm hoặc tệp CV nào được chia sẻ trong hội thoại này.
                </p>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Create Group Modal */}
      {showGroupModal && (
        <div
          className="adm-rbac-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Tạo nhóm trò chuyện mới"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setShowGroupModal(false);
          }}
        >
          <form className="adm-rbac-modal" style={{ maxWidth: 520 }} onSubmit={createGroupChat}>
            <header className="adm-rbac-head">
              <div>
                <h3>
                  <UsersThree size={18} weight="duotone" /> Tạo nhóm trò chuyện mới
                </h3>
                <p>Lập nhóm trao đổi phỏng vấn, đội tuyển dụng hoặc học tập cùng nhiều thành viên.</p>
              </div>
              <button
                type="button"
                className="adm-icon-btn"
                onClick={() => setShowGroupModal(false)}
              >
                <X size={16} />
              </button>
            </header>
            <div className="adm-rbac-body">
              {groupModalError && (
                <div role="alert" className="msg-inline-notice is-err">
                  <WarningCircle size={15} weight="fill" />
                  <span>{groupModalError}</span>
                  <button
                    type="button"
                    className="msg-toast-close"
                    aria-label="Đóng"
                    onClick={() => setGroupModalError("")}
                  >
                    <X size={13} />
                  </button>
                </div>
              )}
              <label>
                <span>Tên nhóm trò chuyện *</span>
                <input
                  required
                  value={groupTitle}
                  onChange={(e) => {
                    setGroupTitle(e.target.value);
                    if (groupModalError) setGroupModalError("");
                  }}
                  placeholder="VD: Nhóm Tuyển dụng Tech Q4"
                  maxLength={140}
                />
              </label>
              <label>
                <span>Danh sách thành viên (@handle hoặc email, cách nhau dấu phẩy) *</span>
                <textarea
                  required
                  rows={3}
                  value={groupMembersInput}
                  onChange={(e) => {
                    setGroupMembersInput(e.target.value);
                    if (groupModalError) setGroupModalError("");
                  }}
                  placeholder="VD: @pbnj, ten@gmail.com"
                />
              </label>
            </div>
            <footer className="adm-rbac-foot">
              <span className="adm-rbac-foot-summary">Tối đa 30 thành viên / nhóm</span>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className="adm-btn adm-btn-ghost"
                  onClick={() => setShowGroupModal(false)}
                >
                  Hủy
                </button>
                <button type="submit" className="adm-btn adm-btn-primary" disabled={busy}>
                  {busy ? "Đang tạo…" : "Tạo nhóm ngay"}
                </button>
              </div>
            </footer>
          </form>
        </div>
      )}
    </div>
  );
}
