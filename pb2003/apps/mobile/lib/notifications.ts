import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import { router } from "expo-router";
import { Platform } from "react-native";
import { api } from "./api";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/** Ask permission, fetch the Expo push token and register it so the GPU worker can ping us on render-complete. */
export async function registerForRenderNotifications(): Promise<void> {
  if (!Device.isDevice) return; // simulators can't receive remote push
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("renders", {
      name: "Render complete",
      importance: Notifications.AndroidImportance.HIGH,
      lightColor: "#00F5D4",
    });
  }
  const { status: existing } = await Notifications.getPermissionsAsync();
  const status = existing === "granted" ? existing : (await Notifications.requestPermissionsAsync()).status;
  if (status !== "granted") return;

  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  try {
    const { data } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    await api.registerDevice(data, Platform.OS === "ios" ? "ios" : "android");
  } catch (e) {
    console.warn("[P.B.2003] push registration skipped:", e);
  }
}

/** Tapping a "render complete" notification deep-links into the studio for that tool. */
export function listenForNotificationTaps() {
  const sub = Notifications.addNotificationResponseReceivedListener((resp) => {
    const data = resp.notification.request.content.data as { jobId?: string; tool?: string };
    if (data?.tool) router.push({ pathname: "/studio/[tool]", params: { tool: data.tool, job: data.jobId ?? "" } });
  });
  return () => sub.remove();
}

/** Local fallback when push isn't configured: fire a notification when a watched job finishes in the background. */
export async function localRenderDone(title: string, body: string) {
  await Notifications.scheduleNotificationAsync({ content: { title, body, sound: true }, trigger: null });
}
