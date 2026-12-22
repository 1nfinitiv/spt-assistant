import { useSyncExternalStore } from "react";
export interface AppSettings {
  name: string;
  email: string;
  role: string;
  organization: string;
  density: string;
  rows: number;
  notifications: boolean[];
}
const defaults: AppSettings = {
  name: "Специалист",
  email: "",
  role: "Педагог-психолог",
  organization: "МБОУ «Гимназия № 12»",
  density: "compact",
  rows: 10,
  notifications: [true, true, false],
};
let settings = defaults;
if (typeof window !== "undefined") {
  try {
    settings = { ...defaults, ...JSON.parse(localStorage.getItem("spt-profile") || "{}") };
  } catch {
    settings = defaults;
  }
}
const listeners = new Set<() => void>();
export const settingsStore = {
  get: () => settings,
  update: (patch: Partial<AppSettings>) => {
    settings = { ...settings, ...patch };
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem("spt-profile", JSON.stringify(settings));
      } catch {
        console.warn("Настройки доступны только в текущем сеансе");
      }
    }
    listeners.forEach((l) => l());
  },
  subscribe: (fn: () => void) => {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
};
export function useSettings() {
  return useSyncExternalStore(settingsStore.subscribe, settingsStore.get, () => defaults);
}
