const STARS = [
  { top: "22%", left: "12%", delay: "0s" },
  { top: "64%", left: "7%", delay: "-2.4s" },
  { top: "12%", left: "78%", delay: "-1.1s" },
  { top: "48%", left: "92%", delay: "-3.6s" },
  { top: "78%", left: "68%", delay: "-4.7s" },
  { top: "34%", left: "38%", delay: "-5.3s" },
];

export function Aurora() {
  return (
    <div className="aurora" aria-hidden>
      <div className="aurora-orbits">
        <span className="aurora-ring r1" />
        <span className="aurora-ring r2" />
        <span className="aurora-ring r3" />
        <span className="aurora-ring r4" />
      </div>
      <span className="aurora-glow a" />
      <span className="aurora-glow b" />
      {STARS.map((star) => (
        <span
          key={`${star.top}-${star.left}`}
          className="aurora-dot"
          style={{ top: star.top, left: star.left, animationDelay: star.delay }}
        />
      ))}
    </div>
  );
}
