import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { useFonts } from "expo-font";
import { Syne_700Bold, Syne_800ExtraBold } from "@expo-google-fonts/syne";
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from "@expo-google-fonts/inter";
import { JetBrainsMono_500Medium } from "@expo-google-fonts/jetbrains-mono";
import { useEffect, useState } from "react";
import { loadSavedServer } from "@/lib/api";
import { listenForNotificationTaps, registerForRenderNotifications } from "@/lib/notifications";
import { theme } from "@/lib/theme";

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ Syne_700Bold, Syne_800ExtraBold, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, JetBrainsMono_500Medium });
  const [serverLoaded, setServerLoaded] = useState(false);
  const loaded = fontsLoaded && serverLoaded;

  useEffect(() => {
    loadSavedServer().finally(() => setServerLoaded(true));
  }, []);

  useEffect(() => {
    if (loaded) SplashScreen.hideAsync().catch(() => {});
  }, [loaded]);

  useEffect(() => {
    if (!serverLoaded) return;
    registerForRenderNotifications();
    return listenForNotificationTaps();
  }, [serverLoaded]);

  if (!loaded) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <BottomSheetModalProvider>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: theme.colors.bg },
            headerTintColor: theme.colors.ink,
            headerTitleStyle: { fontFamily: theme.font.displayBold },
            headerShadowVisible: false,
            contentStyle: { backgroundColor: theme.colors.bg },
          }}
        >
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="studio/[tool]" options={{ title: "" }} />
          <Stack.Screen name="gallery" options={{ title: "My Creations" }} />
          <Stack.Screen name="server" options={{ title: "Server" }} />
          <Stack.Screen name="live" options={{ title: "P.B.2003 Studio" }} />
        </Stack>
      </BottomSheetModalProvider>
    </GestureHandlerRootView>
  );
}
