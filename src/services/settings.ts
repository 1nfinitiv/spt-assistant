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
  name: "Анна Смирнова",
  email: "psychologist@example.org",
  role: "Педагог-психолог",
  organization: "МБОУ «Гимназия № 12»",
  density: "compact",
  rows: 10,
  notifications: [true, true, false],
};
let settings = defaults;
const listeners = new Set<() => void>();
export const settingsStore = {
  get: () => settings,
  update: (patch: Partial<AppSettings>) => {
    settings = { ...settings, ...patch };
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
