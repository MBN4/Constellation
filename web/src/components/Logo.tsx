import { cn } from "@/lib/utils";

/**
 * The Constellation mark: a solid cobalt core inside two orbit rings.
 * Purely solid colours, animated with CSS transforms.
 */
export function Logo({
  size = 40,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <span
      className={cn("logo", className)}
      style={{ width: size, height: size }}
      aria-hidden
    >
      <span className="logo-ring">
        <span className="logo-sat" />
      </span>
      <span className="logo-ring two">
        <span className="logo-sat" />
      </span>
      <span
        className="logo-core"
        style={{ width: Math.round(size * 0.42), height: Math.round(size * 0.42) }}
      />
    </span>
  );
}
