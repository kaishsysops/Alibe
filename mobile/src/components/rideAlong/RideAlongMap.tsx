import React, { useEffect, useMemo, useRef } from "react";
import { Linking, View } from "react-native";
import { WebView as RNWebView } from "react-native-webview";

// The library's combined iOS/Android/Windows prop types resolve to `never`
// under this TypeScript setup; the props below are checked by hand.
const WebView = RNWebView as unknown as React.ComponentType<any>;
import { useTheme } from "../../theme/ThemeContext";
import { webBase } from "../../utils/share";
import { mapQuery, mapState, parseMessage, RideAlongMapProps } from "./mapProps";

// Phone apps: the Ride Along map page in a WebView. The page can't navigate
// anywhere else; the map's credit links open in the browser.
export default function RideAlongMap(props: RideAlongMapProps) {
  const { colors } = useTheme();
  const ref = useRef<{ injectJavaScript: (js: string) => void } | null>(null);
  const ready = useRef(false);
  const base = webBase();
  const dark = colors.scheme === "dark";
  // The page loads once per mode and theme; later changes are pushed in.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const uri = useMemo(() => `${base}/ride-along/map.html?${mapQuery(props, dark)}`, [base, props.mode, dark]);
  const state = JSON.stringify(mapState(props));
  const push = () => ref.current?.injectJavaScript(`window.rideAlong && window.rideAlong.set(${state});true;`);

  useEffect(() => {
    if (ready.current) push();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
  useEffect(() => {
    if (ready.current && props.recenterKey) ref.current?.injectJavaScript("window.rideAlong && window.rideAlong.recenter();true;");
  }, [props.recenterKey]);

  return (
    <View style={[{ backgroundColor: colors.background, overflow: "hidden" }, props.style]} pointerEvents={props.interactive === false ? "none" : "auto"}>
      <WebView
        ref={ref}
        source={{ uri }}
        style={{ flex: 1, backgroundColor: colors.background }}
        originWhitelist={[base]}
        javaScriptEnabled
        setSupportMultipleWindows={false}
        allowsLinkPreview={false}
        bounces={false}
        scrollEnabled={false}
        overScrollMode="never"
        geolocationEnabled={false}
        onShouldStartLoadWithRequest={(req: { url: string }) => {
          if (req.url.startsWith(`${base}/ride-along/`)) return true;
          if (/^https:\/\//.test(req.url)) Linking.openURL(req.url).catch(() => {});
          return false;
        }}
        onMessage={(e: { nativeEvent: { data: string } }) => {
          const m = parseMessage(e.nativeEvent.data);
          if (!m) return;
          if (m.type === "ready") {
            ready.current = true;
            push();
            props.onReady?.();
          } else if (m.type === "error") props.onError?.();
          else if (m.type === "moved") props.onMoved?.();
          else if (m.type === "center") props.onCenter?.({ lat: m.lat, lng: m.lng });
        }}
        onError={() => props.onError?.()}
        onHttpError={() => props.onError?.()}
      />
    </View>
  );
}
