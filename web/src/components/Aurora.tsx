import { useEffect, useRef } from "react";
import { useReducedMotion } from "framer-motion";
import { useApp } from "@/lib/store";

// Project circular cross-sections along a trefoil. The tangent determines
// the apparent tilt of each disc, and the depth determines draw order.
export function HelixKnot() {
  const ref = useRef<HTMLCanvasElement>(null);
  const quiet = useApp(s => s.settings.reduceMotion);
  const reduced = useReducedMotion();

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const ratio = Math.min(2, window.devicePixelRatio);
    canvas.width = 360 * ratio;
    canvas.height = 260 * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 180 * ratio, 130 * ratio);
    const metal = ctx.createLinearGradient(0, -27, 0, 27);
    ["#fff2cf", "#e5a062", "#673620", "#271911", "#ab592a", "#ffcb88"].forEach((c,i) =>
      metal.addColorStop(i / 5, c));
    const { sin, cos, PI } = Math;
    let x = 0, y = 0, targetX = 0, targetY = 0, frame = 0, last = 0, clock = 0;
    const move = (e: PointerEvent) => {
      targetX = e.clientX / window.innerWidth - .5;
      targetY = e.clientY / window.innerHeight - .5;
    };
    const draw = (time: number) => {
      x += (targetX - x) * .05;
      y += (targetY - y) * .05;
      const a = .34 * sin(time * .55) + x * .8;
      const b = .25 * cos(time * .48) - y * .8;
      const point = (t: number) => {
        const u = 38 * (sin(t) + 2 * sin(2*t));
        const v = 30 * (cos(t) - 2 * cos(2*t)) - 13;
        const w = -43 * sin(3*t);
        const z = w*cos(a) - u*sin(a);
        return { x: u*cos(a) + w*sin(a), y: v*cos(b) - z*sin(b), z: v*sin(b) + z*cos(b) };
      };
      const discs = Array.from({length: 184}, (_,i) => {
        const t = (i * 2 * PI / 184) + time * .075;
        const p = point(t), q = point(t+.001);
        return { ...p, dx: q.x-p.x, dy: q.y-p.y, dz: q.z-p.z };
      }).sort((p,q) => p.z-q.z);
      ctx.clearRect(-180,-130,360,260);
      for (const d of discs) {
        const tilt = Math.abs(d.dz) / Math.hypot(d.dx,d.dy,d.dz);
        ctx.save();
        ctx.translate(d.x,d.y);
        ctx.rotate(Math.atan2(d.dy,d.dx));
        ctx.beginPath();
        ctx.ellipse(0,0,Math.max(4.5,26*tilt),26,0,0,2*PI);
        ctx.fillStyle = metal;
        ctx.fill();
        ctx.strokeStyle = "rgba(255,211,151," + (.6 + d.z * .004) + ")";
        ctx.lineWidth = .85;
        ctx.stroke();
        ctx.restore();
      }
    };
    draw(0);
    if (quiet || reduced) return;
    const tick = (now: number) => {
      if (now - last >= 15) {
        clock += Math.min(50, now - last) / 1000;
        draw(clock);
        last = now;
      }
      frame = requestAnimationFrame(tick);
    };
    const observer = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      if (entry.isIntersecting) frame = requestAnimationFrame(tick);
    });
    observer.observe(canvas);
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("pointermove", move);
    };
  }, [quiet, reduced]);
  return <canvas className="knot" ref={ref} aria-hidden />;
}

export function Aurora() {
  const chat = useApp(s => s.surface === "chat");
  if (!chat) return null;
  return (
    <div className="aurora" aria-hidden>
      <svg viewBox="0 0 1440 420" preserveAspectRatio="none">
        {Array.from({length: 32}, (_, i) => (
          <path key={i} d={`M-20 ${45+i*8} C260 ${415-i*9} 340 445 740 440 S1240 ${120+i*10} 1460 ${240-i*7}`} />
        ))}
      </svg>
    </div>
  );
}
