import {
  Asterisk,
  BrainCircuit,
  Boxes,
  Command,
  Cpu,
  Feather,
  Github,
  Hexagon,
  Microchip,
  Orbit,
  Sparkles,
  Wind,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { ProviderId } from "@/lib/types";

interface ProviderVisual {
  icon: LucideIcon;
  accent: string;
  soft: string;
}

export const PROVIDER_VISUALS: Record<ProviderId, ProviderVisual> = {
  openrouter: { icon: Orbit, accent: "#8d99ff", soft: "rgba(141,153,255,0.14)" },
  gemini: { icon: Sparkles, accent: "#60a5fa", soft: "rgba(96,165,250,0.14)" },
  groq: { icon: Zap, accent: "#fb923c", soft: "rgba(251,146,60,0.14)" },
  cerebras: { icon: Cpu, accent: "#f472b6", soft: "rgba(244,114,182,0.14)" },
  mistral: { icon: Wind, accent: "#fbbf24", soft: "rgba(251,191,36,0.14)" },
  github: { icon: Github, accent: "#94a3b8", soft: "rgba(148,163,184,0.14)" },
  sambanova: { icon: Hexagon, accent: "#f97316", soft: "rgba(249,115,22,0.14)" },
  nvidia: { icon: Microchip, accent: "#76b900", soft: "rgba(118,185,0,0.14)" },
  ollama: { icon: Boxes, accent: "#34d399", soft: "rgba(52,211,153,0.14)" },
  openai: { icon: Asterisk, accent: "#22d3ee", soft: "rgba(34,211,238,0.14)" },
  anthropic: { icon: Feather, accent: "#fb7185", soft: "rgba(251,113,133,0.14)" },
  xai: { icon: Command, accent: "#e879f9", soft: "rgba(232,121,249,0.14)" },
};

export function ProviderMark({
  provider,
  size = "md",
  muted = false,
  className,
}: {
  provider: ProviderId;
  size?: "xs" | "sm" | "md" | "lg";
  muted?: boolean;
  className?: string;
}) {
  const visual = PROVIDER_VISUALS[provider] ?? PROVIDER_VISUALS.openrouter;
  const Icon = visual.icon;
  const dims = {
    xs: "h-5 w-5 rounded-[6px]",
    sm: "h-7 w-7 rounded-[8px]",
    md: "h-9 w-9 rounded-[10px]",
    lg: "h-11 w-11 rounded-xl",
  }[size];
  const icon = { xs: 11, sm: 14, md: 17, lg: 20 }[size];
  return (
    <span
      className={cn("grid shrink-0 place-items-center border", dims, className)}
      style={{
        background: muted ? `${visual.accent}0d` : visual.soft,
        borderColor: muted ? `${visual.accent}24` : `${visual.accent}33`,
        color: visual.accent,
        opacity: muted ? 0.62 : 1,
        boxShadow: muted ? "none" : `inset 0 1px 0 rgba(255,255,255,0.06)`,
      }}
    >
      <Icon size={icon} strokeWidth={1.9} />
    </span>
  );
}

export function providerAccent(provider: ProviderId): string {
  return (PROVIDER_VISUALS[provider] ?? PROVIDER_VISUALS.openrouter).accent;
}

export { BrainCircuit };
