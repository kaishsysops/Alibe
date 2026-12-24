import React, { useEffect, useMemo, useRef } from "react";
import { View } from "react-native";
import { useTheme } from "../../theme/ThemeContext";
import { mapQuery, mapState, parseMessage, RideAlongMapProps } from "./mapProps";

// Website: the Ride Along map page in a same-site iframe. Same origin, so the
// app calls the page's window.rideAlong directly and the page calls back
// through window.rideAlongHost; no cross-site messages to trust.
type MapWindow = Window & { rideAlong?: { set: (s: unknown) => void; recenter: () => void }; rideAlongHost?: (m: unknown) => void };

export default function RideAlongMap(props: RideAlongMapProps) {
  const { colors } = useTheme();
  const frame = useRef<HTMLIFrameElement | null>(null);
  const ready = useRef(false);
  const dark = colors.scheme === "dark";
  // The page loads once per mode and theme; later changes are pushed in.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const src = useMemo(() => `/ride-along/map.html?${mapQuery(props, dark)}`, [props.mode, dark]);
  const stateKey = JSON.stringify(mapState(props));
  const latest = useRef(props);
  latest.current = props;

  const win = () => frame.current?.contentWindow as MapWindow | null | undefined;

  useEffect(() => {
    if (ready.current) win()?.rideAlong?.set(JSON.parse(stateKey));
  }, [stateKey]);
  useEffect(() => {
    if (ready.current && props.recenterKey) win()?.rideAlong?.recenter();
  }, [props.recenterKey]);

  const attach = () => {
    const w = win();
    if (!w) return;
    ready.current = false;
    w.rideAlongHost = (raw: unknown) => {
      const m = parseMessage(raw);
      if (!m) return;
      const h = latest.current;
      if (m.type === "ready") {
        ready.current = true;
        w.rideAlong?.set(mapState(h));
        h.onReady?.();
      } else if (m.type === "error") h.onError?.();
      else if (m.type === "moved") h.onMoved?.();
      else if (m.type === "center") h.onCenter?.({ lat: m.lat, lng: m.lng });
    };
  };

  return (
    <View style={[{ backgroundColor: colors.background, overflow: "hidden" }, props.style]} pointerEvents={props.interactive === false ? "none" : "auto"}>
      {React.createElement("iframe", {
        ref: (el: HTMLIFrameElement | null) => {
          frame.current = el;
        },
        // The page announces "ready" after its map loads, well after this
        // fires, so the host hook is always in place in time.
        onLoad: attach,
        src,
        title: "Ride Along map",
        style: { border: 0, width: "100%", height: "100%", display: "block", background: colors.background },
        referrerPolicy: "same-origin",
      })}
    </View>
  );
}
