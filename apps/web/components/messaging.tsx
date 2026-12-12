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

  return (
    <div className="portal-container" style={{ maxWidth: 1280 }}>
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

      <div className={`msg-shell ${selected ? "has-active" : ""}`}>
        {/* LEFT COLUMN — Zalo / Messenger Sidebar */}
        <aside className="panel msg-sidebar">
          <div className="msg-sidebar-head">
            <h1>Tin nhắn</h1>
            <div className="msg-head-btns">
              <button
                type="button"
                className="adm-btn adm-btn-ghost"
                title="Tạo nhóm trò chuyện mới"
                onClick={() => {
                  setGroupModalError("");
                  setShowGroupModal(true);
                }}
              >
                <UsersThree size={15} /> Tạo nhóm
              </button>
              <button
                type="button"
                className="adm-btn adm-btn-primary"
                title="Nhắn tin 1-1 mới"
                onClick={() => setShowNewChatInput((v) => !v)}
              >
                <Plus size={15} /> Mới
              </button>
            </div>
          </div>

          {showNewChatInput && (
            <form className="msg-new-form" onSubmit={createDirectChat}>
              <input
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                placeholder="Nhập @handle, email hoặc ID người nhận…"
                required
              />
              <button type="submit" className="adm-btn adm-btn-primary" disabled={busy}>
                Mở
              </button>
            </form>
          )}

          {/* Global Conversation + Full-Text Message Search */}
          <div className="msg-search-wrap">
            <MagnifyingGlass size={15} />
            <input
              type="search"
              aria-label="Tìm kiếm hội thoại hoặc văn bản tin nhắn"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên, nhóm hoặc nội dung tin nhắn…"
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

          {/* Zalo / Messenger Folder Pills */}
          <div className="msg-folder-tabs" role="tablist" aria-label="Ngăn tin nhắn">
            {(
              [
                ["ALL", `Tất cả (${counts.all})`],
                ["UNREAD", `Chưa đọc (${counts.unread})`],
                ["REQUEST", `Tin nhắn chờ (${counts.request})`],
                ["GROUP", `Nhóm (${counts.group})`],
                ["ARCHIVED", `Lưu trữ (${counts.archived})`],
              ] as const
            ).map(([key, lbl]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={folderTab === key}
                className={`msg-folder-pill ${folderTab === key ? "is-active" : ""}`}
                onClick={() => setFolderTab(key)}
              >
                {lbl}
              </button>
            ))}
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
          <div className="msg-conv-list">
            {visibleConversations.length === 0 ? (
              <p className="msg-empty-sub" style={{ padding: "22px 10px", textAlign: "center" }}>
                {folderTab === "REQUEST"
                  ? "Không có tin nhắn chờ từ người lạ."
                  : folderTab === "ARCHIVED"
                    ? "Chưa có hội thoại nào được lưu trữ."
                    : folderTab === "GROUP"
                      ? "Bạn chưa tham gia nhóm trò chuyện nào. Bấm + Tạo nhóm để bắt đầu."
                      : "Chưa có cuộc trò chuyện phù hợp."}
              </p>
            ) : (
              visibleConversations.map((c) => {
                const name = getConversationName(c);
                const other = getOtherParticipant(c);
                const last = c.messages[0];
                const active = selected === c.id;
                return (
                  <div
                    key={c.id}
                    className={`msg-conv-row ${active ? "is-active" : ""}`}
                  >
                    <button
                      type="button"
                      className="msg-conv-main"
                      onClick={() => void selectConversation(c.id)}
                    >
                      <div className={`msg-avatar ${c.type === "GROUP" ? "is-group" : ""}`}>
                        {c.type === "GROUP" ? (
                          <UsersThree size={18} weight="fill" />
                        ) : (
                          name.slice(0, 2).toUpperCase()
                        )}
                        {c.type !== "GROUP" && other?.online && (
                          <span className="msg-online-dot" />
                        )}
                      </div>
                      <div className="msg-conv-info">
                        <div className="msg-conv-top">
                          <strong className="msg-conv-name">
                            {c.isPinned && <PushPin size={12} weight="fill" className="msg-pin-ico" />}
                            <span>{name}</span>
                            {c.type !== "GROUP" && (
                              <UserStarBadge
                                starTier={other?.user?.starTier}
                                isVerified={other?.user?.isVerified}
                                size={12}
                              />
                            )}
                          </strong>
                          <small>
                            {last
                              ? new Date(last.sentAt).toLocaleTimeString("vi-VN", {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })
                              : ""}
                          </small>
                        </div>
                        <div className="msg-conv-bottom">
                          <span className="msg-conv-preview">
                            {last ? last.content : "Chưa có tin nhắn"}
                          </span>
                          {(c.unreadCount || 0) > 0 && (
                            <span className="msg-unread-badge">{c.unreadCount}</span>
                          )}
                        </div>
                      </div>
                    </button>

                    <div className="msg-conv-quick">
                      <button
                        type="button"
                        title={c.isPinned ? "Bỏ ghim" : "Ghim lên đầu"}
                        aria-label={c.isPinned ? "Bỏ ghim" : "Ghim"}
                        onClick={() =>
                          void updateConvState(
                            c.id,
                            { isPinned: !c.isPinned },
                            c.isPinned ? "Đã bỏ ghim hội thoại." : "Đã ghim hội thoại lên đầu.",
                          )
                        }
                      >
                        <PushPin size={13} weight={c.isPinned ? "fill" : "regular"} />
                      </button>
                      <button
                        type="button"
                        title={c.folder === "ARCHIVED" ? "Khôi phục về Hộp thư" : "Lưu trữ hội thoại"}
                        aria-label={c.folder === "ARCHIVED" ? "Bỏ lưu trữ" : "Lưu trữ"}
                        onClick={() =>
                          void updateConvState(
                            c.id,
                            { folder: c.folder === "ARCHIVED" ? "INBOX" : "ARCHIVED" },
                            c.folder === "ARCHIVED"
                              ? "Đã chuyển hội thoại về Hộp thư chính."
                              : "Đã chuyển hội thoại vào Lưu trữ.",
                          )
                        }
                      >
                        <Archive size={13} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* RIGHT COLUMN — Active Chat Window */}
        <section className="panel msg-chat-pane">
          {!activeConv ? (
            <div className="msg-chat-empty">
              <UsersThree size={38} weight="duotone" />
              <h2>Chọn cuộc trò chuyện để bắt đầu</h2>
              <p>
                Hỗ trợ phân ngăn Tin nhắn chờ, Tạo nhóm trao đổi, Ghim/Lưu trữ và Tra cứu nhanh văn bản tin nhắn.
              </p>
            </div>
          ) : (
            <>
              <header className="msg-chat-head">
                <div className="msg-chat-peer">
                  <button
                    type="button"
                    className="adm-btn adm-btn-ghost msg-mobile-back"
                    onClick={closeMobileChat}
                  >
                    ←
                  </button>
                  <div className={`msg-avatar ${activeConv.type === "GROUP" ? "is-group" : ""}`}>
                    {activeConv.type === "GROUP" ? (
                      <UsersThree size={18} weight="fill" />
                    ) : (
                      getConversationName(activeConv).slice(0, 2).toUpperCase()
                    )}
                  </div>
                  <div>
                    <strong style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      {getConversationName(activeConv)}
                      {activeConv.type !== "GROUP" && (
                        <UserStarBadge
                          starTier={getOtherParticipant(activeConv)?.user?.starTier}
                          isVerified={getOtherParticipant(activeConv)?.user?.isVerified}
                          size={14}
                        />
                      )}
                    </strong>
                    <small>
                      {activeConv.type === "GROUP"
                        ? `${activeConv.participants.length} thành viên`
                        : getOtherParticipant(activeConv)?.online
                          ? "Đang hoạt động"
                          : getOtherParticipant(activeConv)?.user?.profile?.headline || "Thành viên Life"}
                    </small>
                  </div>
                </div>

                <div className="msg-chat-tools">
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
                    <MagnifyingGlass size={16} />
                  </button>
                  <button
                    type="button"
                    className="adm-icon-btn"
                    title={activeConv.isMuted ? "Bật thông báo" : "Tắt thông báo"}
                    onClick={() =>
                      void updateConvState(
                        activeConv.id,
                        { isMuted: !activeConv.isMuted },
                        activeConv.isMuted ? "Đã bật lại thông báo." : "Đã tắt thông báo hội thoại.",
                      )
                    }
                  >
                    {activeConv.isMuted ? <BellSlash size={16} /> : <Bell size={16} />}
                  </button>
                  <button
                    type="button"
                    className="adm-icon-btn"
                    title={activeConv.folder === "ARCHIVED" ? "Bỏ lưu trữ" : "Lưu trữ"}
                    onClick={() =>
                      void updateConvState(
                        activeConv.id,
                        { folder: activeConv.folder === "ARCHIVED" ? "INBOX" : "ARCHIVED" },
                        activeConv.folder === "ARCHIVED" ? "Đã khôi phục hội thoại." : "Đã lưu trữ hội thoại.",
                      )
                    }
                  >
                    <Archive size={16} />
                  </button>
                  {activeConv.type === "GROUP" && (
                    <button
                      type="button"
                      className={`adm-btn adm-btn-ghost ${showGroupDrawer ? "is-active" : ""}`}
                      onClick={() => {
                        setRenameGroupDraft(activeConv.title || "");
                        setShowGroupDrawer((v) => !v);
                      }}
                    >
                      <UsersThree size={15} /> Nhóm
                    </button>
                  )}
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
                  <span className="mono" style={{ fontSize: 12, color: "var(--muted)" }}>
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

              {/* Message Request Banner (Zalo/Messenger style) */}
              {activeConv.folder === "REQUEST" && (
                <div className="msg-request-banner" role="region" aria-label="Tin nhắn chờ">
                  <div>
                    <strong>Tin nhắn chờ từ người chưa kết nối</strong>
                    <p>Chấp nhận để chuyển sang Hộp thư chính hoặc Lưu trữ nếu bạn không muốn tiếp tục.</p>
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      type="button"
                      className="adm-btn adm-btn-primary"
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
                      className="adm-btn adm-btn-ghost"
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
                      <span key={p.userId} className="rag-chip">
                        {p.user?.profile?.fullName || p.user?.username || "Thành viên"}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Message Bubbles */}
              <div ref={messagesScrollRef} className="msg-bubbles-scroll">
                {messages.map((m) => {
                  const mine = m.senderId === userId;
                  const sender = activeConv.participants.find(
                    (p) => p.userId === m.senderId,
                  );
                  const isFocused = highlightedMsgId === m.id;
                  return (
                    <div
                      key={m.id}
                      id={`msg-bubble-${m.id}`}
                      className={`msg-bubble-row ${mine ? "is-mine" : ""} ${isFocused ? "is-highlighted" : ""}`}
                    >
                      {!mine && activeConv.type === "GROUP" && (
                        <small className="msg-sender-label">
                          {sender?.user?.profile?.fullName || sender?.user?.username || "Thành viên"}
                        </small>
                      )}
                      <div className="msg-bubble">
                        <p>{highlightTerm(m.content, inChatQuery || searchQuery)}</p>
                        <time>
                          {new Date(m.sentAt).toLocaleTimeString("vi-VN", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </time>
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

              {/* Composer */}
              <form className="msg-composer" onSubmit={send}>
                <input
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Nhập tin nhắn… (Enter để gửi)"
                  maxLength={5000}
                />
                <button
                  type="submit"
                  className="mock-primary-btn"
                  disabled={busy || !content.trim()}
                >
                  <PaperPlaneRight size={15} weight="fill" /> Gửi
                </button>
              </form>
            </>
          )}
        </section>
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
