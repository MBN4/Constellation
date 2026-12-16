import { useNow } from "@/lib/hooks";
import { formatCountdown, resetClock } from "@/lib/utils";
import { cn } from "@/lib/utils";

export function Countdown({
  until,
  className,
  showClock = false,
}: {
  until: number;
  className?: string;
  showClock?: boolean;
}) {
  const now = useNow(1000);
  const remaining = until - now;
  return (
    <span className={cn("tabular-nums", className)} title={`Resets ${resetClock(until, now)}`}>
      {remaining <= 0 ? "resetting…" : formatCountdown(remaining)}
      {showClock && remaining > 0 ? (
        <span className="ml-1.5 text-[10px] opacity-60">· {resetClock(until, now)}</span>
      ) : null}
    </span>
  );
}

export function CountdownRing({
  until,
  windowMs,
  size = 26,
}: {
  until: number;
  windowMs: number;
  size?: number;
}) {
  const now = useNow(1000);
  const remaining = Math.max(0, until - now);
  const fraction = Math.min(1, remaining / windowMs);
  const stroke = 2.5;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  return (
    <span className="relative inline-grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#f2b34c"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - fraction)}
          style={{ transition: "stroke-dashoffset 1s linear" }}
        />
      </svg>
      <span className="absolute text-[8px] font-medium tabular-nums text-amber-200/90">
        {remaining <= 0 ? "0" : formatCountdown(remaining).replace(/[a-z]+/g, "").slice(0, 3)}
      </span>
    </span>
  );
}
