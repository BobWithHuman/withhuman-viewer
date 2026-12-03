import type { ReactNode } from "react";
import type { SettingsSidebarItem } from "@/pages/SettingsPage/use-settings-sidebar-items";

export interface CustomSettingsPageFrameProps {
  children: ReactNode;
  description: string;
  items: SettingsSidebarItem[];
  title: string;
}

export default function CustomSettingsPageFrame({
  children,
}: CustomSettingsPageFrameProps) {
  // withhuman: settings are one canvas (withhuman/chrome/SetupCanvas) with its own way back and
  // panel; no page header, menu or card frame around it.
  return <div className="flow-page-positioning flex h-full w-full overflow-hidden">{children}</div>;
}
