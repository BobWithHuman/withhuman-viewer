// The settings page's menu: 훅 and 엔진 only (Langflow's own sections have no backing here), with
// Langflow's icon style; and their routes, added under /settings through Langflow's
// CustomRoutesStore seam.

import { L } from "../i18n/lang";
import { Route } from "react-router-dom";
import ForwardedIconComponent from "@/components/common/genericIconComponent";
import type { SettingsSidebarItem } from "@/pages/SettingsPage/use-settings-sidebar-items";
import SetupCanvas from "./SetupCanvas";

const icon = (name: string) => <ForwardedIconComponent name={name} className="w-4 flex-shrink-0 justify-start stroke-[1.5]" />;

export const SETTINGS_ITEMS: SettingsSidebarItem[] = [
  { get title() { return L("훅", "Hooks"); }, href: "/settings/hooks", icon: icon("Webhook") },
  { get title() { return L("엔진", "Engine"); }, href: "/settings/engine", icon: icon("Server") },
];

export function settingsRoutes() {
  // Both are the one setup canvas (SetupCanvas), opened on the Mac or on the engine.
  return [<Route key="hooks" path="hooks" element={<SetupCanvas start="mac" />} />, <Route key="engine" path="engine" element={<SetupCanvas start="engine" />} />];
}
