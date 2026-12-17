export function Logo({ size = 40, className }: { size?: number; className?: string }) {
  return <img src="/helix.svg" width={size} height={size} className={className} alt="" />;
}
