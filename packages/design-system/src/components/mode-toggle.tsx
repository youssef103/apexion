"use client";

import { MoonIcon, SunIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "./ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";

export type ModeToggleLabels = {
  button: string;
  light: string;
  dark: string;
  system: string;
};

const defaultLabels: ModeToggleLabels = {
  button: "Theme",
  light: "Light",
  dark: "Dark",
  system: "System",
};

export function ModeToggle({
  labels = defaultLabels,
}: {
  labels?: ModeToggleLabels;
}) {
  const { setTheme } = useTheme();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="ghost" size="icon" aria-label={labels.button} />
        }
      >
        <SunIcon className="scale-100 rotate-0 opacity-100 blur-none transition-[scale,rotate,opacity,filter] duration-200 ease-out-expo motion-reduce:transition-opacity dark:scale-75 dark:-rotate-90 dark:opacity-0 dark:blur-[2px]" />
        <MoonIcon className="absolute scale-75 rotate-90 opacity-0 blur-[2px] transition-[scale,rotate,opacity,filter] duration-200 ease-out-expo motion-reduce:transition-opacity dark:scale-100 dark:rotate-0 dark:opacity-100 dark:blur-none" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => setTheme("light")}>
          {labels.light}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setTheme("dark")}>
          {labels.dark}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setTheme("system")}>
          {labels.system}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
