import React, { useEffect, useState } from "react";
import {
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { normalizeHandle } from "@talentflow/contracts";
import {
  clearSessionTokens,
  mobileRequest,
  saveSessionTokens,
} from "../src/api";

type Tab = "feed" | "explore" | "network" | "jobs" | "profile";

export default function HmbLifeMobileApp() {
  const [user, setUser] = useState<any>(null);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [tab, setTab] = useState<Tab>("feed");
  const [feed, setFeed] = useState<any[]>([]);
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [explore, setExplore] = useState<any>(null);
  const [postText, setPostText] = useState("");
  const [visibility, setVisibility] = useState("PUBLIC");
  const [error, setError] = useState("");

  async function bootstrap() {
    try {
      const me = await mobileRequest("auth/me");
      setUser(me);
      const [posts, pymk, exp] = await Promise.all([
        mobileRequest("feed?limit=20&mode=top"),
        mobileRequest("social/connections/suggestions"),
        mobileRequest("explore"),
      ]);
      setFeed(Array.isArray(posts) ? posts : []);
      setSuggestions(Array.isArray(pymk) ? pymk : []);
      setExplore(exp);
    } catch {
      setUser(null);
    }
  }

  useEffect(() => {
    void bootstrap();
  }, []);

  async function signIn() {
    setError("");
    try {
      const cleanId = identifier.includes("@") && !identifier.startsWith("@")
        ? identifier.trim().toLowerCase()
        : normalizeHandle(identifier);
      const res = await mobileRequest("auth/login", "POST", {
        identifier: cleanId,
        password,
      });
      await saveSessionTokens(res.accessToken, res.refreshToken);
      await bootstrap();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Đăng nhập thất bại.");
    }
  }

  async function createPost() {
    if (!postText.trim()) return;
    try {
      await mobileRequest("social/posts", "POST", {
        content: postText.trim(),
        visibility,
      });
      setPostText("");
      await bootstrap();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể đăng bài.");
    }
  }

  if (!user) {
    return (
      <SafeAreaView style={styles.authContainer}>
        <Text style={styles.kicker}>HMB LIFE</Text>
        <Text style={styles.heading}>Đăng nhập</Text>
        <Text style={styles.sub}>
          Tiếp tục hành trình nghề nghiệp của bạn.
        </Text>
        {!!error && <Text style={styles.error}>{error}</Text>}
        <TextInput
          style={styles.input}
          placeholder="Email hoặc tên người dùng"
          autoCapitalize="none"
          value={identifier}
          onChangeText={setIdentifier}
        />
        <TextInput
          style={styles.input}
          placeholder="Mật khẩu"
          secureTextEntry
          value={password}
          onChangeText={setPassword}
        />
        <TouchableOpacity style={styles.primaryBtn} onPress={signIn}>
          <Text style={styles.primaryBtnText}>Đăng nhập</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.brand}>HMB Life</Text>
        <Text style={styles.handleBadge}>@{user.username}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scrollBody}>
        {tab === "feed" && (
          <>
            <View style={styles.card}>
              <TextInput
                style={styles.input}
                multiline
                placeholder="Chia sẻ kiến thức chuyên môn..."
                value={postText}
                onChangeText={setPostText}
              />
              <View style={styles.rowBetween}>
                <TouchableOpacity
                  onPress={() =>
                    setVisibility((v) =>
                      v === "PUBLIC" ? "CONNECTIONS" : "PUBLIC",
                    )
                  }
                >
                  <Text style={styles.chip}>
                    {visibility === "PUBLIC" ? "🌐 Công khai" : "👥 Người kết nối"}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.smallBtn} onPress={createPost}>
                  <Text style={styles.primaryBtnText}>Đăng</Text>
                </TouchableOpacity>
              </View>
            </View>
            {feed.map((post) => (
              <View key={post.id} style={styles.card}>
                {post.isSponsored && (
                  <Text style={styles.sponsored}>📢 Được tài trợ</Text>
                )}
                <Text style={styles.postAuthor}>
                  {post.author?.profile?.fullName || "Thành viên"}{" "}
                  {post.author?.username ? `@${post.author.username}` : ""}
                </Text>
                <Text style={styles.postBody}>{post.content}</Text>
                <Text style={styles.meta}>
                  👍 {post.likeCount} · 💬 {post.commentCount}
                </Text>
              </View>
            ))}
          </>
        )}

        {tab === "network" &&
          suggestions.map((p) => (
            <View key={p.id} style={styles.card}>
              <Text style={styles.postAuthor}>
                {p.profile?.fullName || "Thành viên"} @{p.username}
              </Text>
              <Text style={styles.meta}>{p.reasonLabel}</Text>
            </View>
          ))}

        {tab === "explore" &&
          explore?.featuredCompanies?.map((c: any) => (
            <View key={c.id} style={styles.card}>
              <Text style={styles.postAuthor}>{c.name}</Text>
              <Text style={styles.meta}>
                {c.activeJobCount} vị trí đang mở
              </Text>
            </View>
          ))}

        {tab === "jobs" &&
          explore?.featuredJobs?.map((j: any) => (
            <View key={j.id} style={styles.card}>
              <Text style={styles.postAuthor}>{j.title}</Text>
              <Text style={styles.meta}>
                {j.companyName} · {j.location || "Linh hoạt"}
              </Text>
            </View>
          ))}

        {tab === "profile" && (
          <View style={styles.card}>
            <Text style={styles.heading}>@{user.username}</Text>
            <Text style={styles.meta}>{user.email}</Text>
            <TouchableOpacity
              style={[styles.primaryBtn, { marginTop: 16 }]}
              onPress={async () => {
                await clearSessionTokens();
                setUser(null);
              }}
            >
              <Text style={styles.primaryBtnText}>Đăng xuất</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>

      <View style={styles.bottomBar}>
        {(
          [
            ["feed", "Bảng tin"],
            ["explore", "Khám phá"],
            ["jobs", "Việc làm"],
            ["network", "Mạng lưới"],
            ["profile", "Hồ sơ"],
          ] as [Tab, string][]
        ).map(([key, label]) => (
          <TouchableOpacity key={key} onPress={() => setTab(key)}>
            <Text style={[styles.tabText, tab === key && styles.tabActive]}>
              {label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f7f8fc" },
  authContainer: { flex: 1, justifyContent: "center", padding: 24, backgroundColor: "#f7f8fc" },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 18,
    paddingVertical: 12,
    backgroundColor: "#fff",
    borderBottomWidth: 1,
    borderBottomColor: "#e3e7f0",
  },
  brand: { fontSize: 19, fontWeight: "700", color: "#17213a" },
  handleBadge: { fontSize: 13, fontWeight: "600", color: "#4f46e5" },
  kicker: { fontSize: 11, fontWeight: "700", color: "#4f46e5", marginBottom: 4 },
  heading: { fontSize: 22, fontWeight: "700", color: "#17213a" },
  sub: { fontSize: 14, color: "#596579", marginVertical: 8 },
  error: { color: "#b91c1c", marginBottom: 8 },
  input: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#e3e7f0",
    borderRadius: 10,
    padding: 12,
    marginBottom: 10,
  },
  primaryBtn: {
    backgroundColor: "#4f46e5",
    paddingVertical: 13,
    borderRadius: 10,
    alignItems: "center",
  },
  smallBtn: {
    backgroundColor: "#4f46e5",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  primaryBtnText: { color: "#fff", fontWeight: "700" },
  scrollBody: { padding: 14, gap: 12 },
  card: {
    backgroundColor: "#fff",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#e3e7f0",
    marginBottom: 10,
  },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  chip: { color: "#4f46e5", fontWeight: "600", fontSize: 13 },
  sponsored: { fontSize: 11, fontWeight: "700", color: "#4f46e5", marginBottom: 4 },
  postAuthor: { fontSize: 15, fontWeight: "700", color: "#17213a" },
  postBody: { fontSize: 14, color: "#1e293b", marginVertical: 6 },
  meta: { fontSize: 12, color: "#596579" },
  bottomBar: {
    flexDirection: "row",
    justifyContent: "space-around",
    paddingVertical: 12,
    backgroundColor: "#fff",
    borderTopWidth: 1,
    borderTopColor: "#e3e7f0",
  },
  tabText: { fontSize: 12, color: "#596579", fontWeight: "600" },
  tabActive: { color: "#4f46e5" },
});
