import { Moon, Sun } from "lucide-react";
import { useApp } from "@/lib/store";
import { cn } from "@/lib/utils";

/** One theme affordance, used in the top bar and settings. */
export function ThemeToggle({ className }: { className?: string }) {
  const theme = useApp((s) => s.theme);
  const toggleTheme = useApp((s) => s.toggleTheme);
  const light = theme !== "dark";

  return (
    <button
      onClick={toggleTheme}
      aria-label={light ? "Switch to dark theme" : "Switch to light theme"}
      title={light ? "Dark theme" : "Light theme"}
      className={cn(
        "grid h-8 w-8 place-items-center rounded-lg text-mute-2 transition hover:bg-overlay/5 hover:text-bone",
        className,
      )}
    >
      {light ? <Moon size={15} /> : <Sun size={15} />}
    </button>
  );
}
