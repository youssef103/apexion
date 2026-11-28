"use client";

import { DEFAULT_WIDGET_COLOR, type WidgetColor } from "@systemcraft/shared";
import {
  createContext,
  type CSSProperties,
  type ReactNode,
  useContext,
  useMemo,
  useState,
} from "react";
import { widgetAccent } from "@/components/widget/widget-theme";

type AccentContextValue = {
  color: WidgetColor;
  setColor: (color: WidgetColor) => void;
};

const AccentContext = createContext<AccentContextValue | null>(null);

/**
 * The dashboard shares the widget accent. Its palette adjusts focus contrast
 * for each theme without changing the color used by the widget.
 */
function accentStyle(color: WidgetColor): CSSProperties {
  const { background, foreground } = widgetAccent(color);
  return {
    "--brand": background,
    "--brand-foreground": foreground,
    "--primary": "var(--brand)",
    "--primary-foreground": "var(--brand-foreground)",
    "--sidebar-primary": "var(--brand)",
    "--sidebar-primary-foreground": "var(--brand-foreground)",
  } as CSSProperties;
}

export function DashboardAccentProvider({
  initialColor = DEFAULT_WIDGET_COLOR,
  children,
}: {
  initialColor?: WidgetColor;
  children: ReactNode;
}) {
  const [color, setColor] = useState(initialColor);
  const value = useMemo(() => ({ color, setColor }), [color]);

  return (
    <AccentContext value={value}>
      <div className="dashboard-palette contents" style={accentStyle(color)}>
        {children}
      </div>
    </AccentContext>
  );
}

export function useDashboardAccent(): AccentContextValue {
  const value = useContext(AccentContext);
  if (!value) {
    throw new Error("useDashboardAccent needs a DashboardAccentProvider");
  }
  return value;
}
