import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { createApiClient, type ApiClient } from "@pb2003/shared";

const CLIENT_KEY = "pb2003.clientId";
const SERVER_KEY = "pb2003.serverUrl";
let cachedClient: string | undefined;

async function clientId(): Promise<string> {
  if (cachedClient) return cachedClient;
  let id = await SecureStore.getItemAsync(CLIENT_KEY);
  if (!id) {
    id = `mob_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
    await SecureStore.setItemAsync(CLIENT_KEY, id);
  }
  cachedClient = id;
  return id;
}

/** Build-time default; the user can change it in the app (Server screen), so one APK works with any deployment. */
export const DEFAULT_SERVER =
  process.env.EXPO_PUBLIC_API_URL ?? (Constants.expoConfig?.extra?.apiUrl as string | undefined) ?? "http://localhost:8000";

let current: ApiClient = createApiClient({ baseUrl: DEFAULT_SERVER, getClientId: clientId });
/** True once the user (or the build) points the app at a real P.B.2003 GPU server. */
let serverConfigured = !!process.env.EXPO_PUBLIC_API_URL;

export function hasServer(): boolean {
  return serverConfigured;
}

/** Stable reference that always forwards to the client for the currently selected server. */
export const api: ApiClient = new Proxy({} as ApiClient, {
  get: (_target, key) => (current as unknown as Record<PropertyKey, unknown>)[key],
});

export function serverUrl(): string {
  return current.baseUrl;
}

export function normalizeServerUrl(input: string): string {
  let url = input.trim().replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  new URL(url); // throws on garbage
  return url;
}

export async function loadSavedServer(): Promise<void> {
  try {
    const saved = await SecureStore.getItemAsync(SERVER_KEY);
    if (saved) {
      current = createApiClient({ baseUrl: saved, getClientId: clientId });
      serverConfigured = true;
    }
  } catch {
    /* keep default */
  }
}

/** Checks the server answers /api/v1/about before switching to it. */
export async function setServer(input: string): Promise<{ name: string; gpu: boolean }> {
  const url = normalizeServerUrl(input);
  const candidate = createApiClient({ baseUrl: url, getClientId: clientId });
  const about = await candidate.about();
  current = candidate;
  serverConfigured = true;
  await SecureStore.setItemAsync(SERVER_KEY, url);
  return { name: about.name, gpu: about.gpu };
}
