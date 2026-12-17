import React from "react";
import { Platform, Switch as RNSwitch, SwitchProps } from "react-native";

// The app's on/off switch. On the web, React Native's Switch ignores
// thumbColor when it's on and paints its own teal knob; this keeps the knob
// the colour asked for (white by default) on every platform.
export default function Switch(props: SwitchProps) {
  const thumb = props.thumbColor ?? "#fff";
  return <RNSwitch {...props} thumbColor={thumb} {...(Platform.OS === "web" ? ({ activeThumbColor: thumb } as object) : {})} />;
}
