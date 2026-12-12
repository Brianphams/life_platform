import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const API_ORIGIN =
  process.env.EXPO_PUBLIC_API_URL || "http://10.0.2.2:3102";

const ACCESS_KEY = "hmblife_access_token";
const REFRESH_KEY = "hmblife_refresh_token";

export async function saveSessionTokens(access: string, refresh: string) {
  await SecureStore.setItemAsync(ACCESS_KEY, access);
  await SecureStore.setItemAsync(REFRESH_KEY, refresh);
}

export async function clearSessionTokens() {
  await SecureStore.deleteItemAsync(ACCESS_KEY);
  await SecureStore.deleteItemAsync(REFRESH_KEY);
}

export async function mobileRequest<T = any>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  let token = await SecureStore.getItemAsync(ACCESS_KEY);
  const doFetch = (bearer: string | null) =>
    fetch(`${API_ORIGIN}/api/v1/${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        "x-client-platform": "mobile",
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

  let res = await doFetch(token);
  if (res.status === 401) {
    const refreshToken = await SecureStore.getItemAsync(REFRESH_KEY);
    if (refreshToken) {
      const refreshRes = await fetch(`${API_ORIGIN}/api/v1/auth/refresh`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-client-platform": "mobile",
        },
        body: JSON.stringify({ refreshToken }),
      });
      if (refreshRes.ok) {
        const next = await refreshRes.json();
        await saveSessionTokens(next.accessToken, next.refreshToken);
        token = next.accessToken;
        res = await doFetch(token);
      }
    }
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.message || "Không thể kết nối máy chủ HMB Life.");
  }
  return json as T;
}

export async function registerPushToken(pushToken: string, deviceName?: string) {
  return mobileRequest("auth/devices", "POST", {
    platform: Platform.OS === "ios" ? "IOS" : "ANDROID",
    pushToken,
    deviceName: deviceName || `${Platform.OS}-device`,
  });
}
