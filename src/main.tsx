import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./style.css";
import { registerPwa } from "./pwa";
import { Capacitor, registerPlugin } from "@capacitor/core";

type PersistentSettingsBridge = { getPersistentSettings(): Promise<{ settings: Record<string, string> }> };
const NativeSettings = registerPlugin<PersistentSettingsBridge>("RadarNative");

async function bootstrap() {
  if (Capacitor.isNativePlatform()) {
    try {
      const result = await NativeSettings.getPersistentSettings();
      for (const [key, value] of Object.entries(result.settings || {})) {
        if (key.startsWith("cra-") && localStorage.getItem(key) === null) localStorage.setItem(key, value);
      }
    } catch {
      // Keep startup available if native settings recovery is temporarily unavailable.
    }
  }
  registerPwa();
  ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode><App /></React.StrictMode>
  );
}

void bootstrap();
