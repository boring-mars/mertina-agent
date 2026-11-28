import { Moon, Sun } from "lucide-react";

import { copy } from "./copy";
import { useTheme } from "./theme";

export function ThemeToggle() {
  const { theme, toggle } = useTheme();
  return (
    <button
      type="button"
      aria-label={copy.theme.toggle}
      title={copy.theme.toggle}
      className="grid size-[30px] place-items-center rounded-lg text-muted-foreground hover:bg-hover hover:text-text"
      onClick={toggle}
    >
      {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </button>
  );
}
