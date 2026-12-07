import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { Easing, useAnimatedProps, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import Svg, { Circle, Defs, LinearGradient, Stop } from "react-native-svg";
import { statusLabel, telemetryLine, type Job } from "@pb2003/shared";
import { theme } from "@/lib/theme";

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export function ProgressRing({ job, size = 200 }: { job?: Job; size?: number }) {
  const stroke = 10;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const target = job?.status === "succeeded" ? 1 : job?.progress ?? 0;
  const running = job?.status === "running" || job?.status === "queued";

  const progress = useSharedValue(0);
  const spin = useSharedValue(0);

  useEffect(() => {
    progress.value = withTiming(target, { duration: 500, easing: Easing.out(Easing.cubic) });
  }, [target, progress]);

  useEffect(() => {
    spin.value = running ? withRepeat(withTiming(1, { duration: 1600, easing: Easing.linear }), -1) : 0;
  }, [running, spin]);

  const barProps = useAnimatedProps(() => ({ strokeDashoffset: c * (1 - progress.value) }));
  const cometStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value * 360}deg` }], opacity: running ? 1 : 0 }));

  return (
    <View style={{ alignItems: "center", gap: 14 }}>
      <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
        <Animated.View style={[StyleSheet.absoluteFill, cometStyle]}>
          <View style={[styles.comet, { top: 0, left: size / 2 - 5 }]} />
        </Animated.View>
        <Svg width={size} height={size} style={{ position: "absolute", transform: [{ rotate: "-90deg" }] }}>
          <Defs>
            <LinearGradient id="g" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={theme.colors.cyan} />
              <Stop offset="1" stopColor={theme.colors.violetBright} />
            </LinearGradient>
          </Defs>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,0.08)" strokeWidth={stroke} fill="none" />
          <AnimatedCircle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={job?.status === "failed" ? theme.colors.danger : "url(#g)"}
            strokeWidth={stroke}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={c}
            animatedProps={barProps}
          />
        </Svg>
        <Text style={styles.value}>
          {Math.round(target * 100)}
          <Text style={styles.pct}>%</Text>
        </Text>
        <Text style={styles.stage} numberOfLines={1}>
          {statusLabel(job)}
        </Text>
      </View>
      {!!job?.telemetry && <Text style={styles.telemetry}>{telemetryLine(job.telemetry)}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  comet: { position: "absolute", width: 10, height: 10, borderRadius: 5, backgroundColor: theme.colors.cyan, shadowColor: theme.colors.cyan, shadowRadius: 10, shadowOpacity: 1 },
  value: { fontFamily: theme.font.mono, fontSize: 40, color: theme.colors.ink, letterSpacing: -1.5 },
  pct: { fontSize: 16, color: theme.colors.inkFaint },
  stage: { fontFamily: theme.font.mono, fontSize: 11, color: theme.colors.inkDim, marginTop: 4, maxWidth: 140 },
  telemetry: { fontFamily: theme.font.mono, fontSize: 11, color: theme.colors.inkDim, textAlign: "center", paddingHorizontal: 20 },
});
