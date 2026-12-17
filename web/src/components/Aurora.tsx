import { useApp } from "@/lib/store";

export function Aurora() {
  const chat = useApp(s => s.surface === "chat");
  return (
    <div className="aurora" data-chat={chat} aria-hidden>
      <div className="night-sky" />
      <div className="starlight">
        {Array.from({ length: 32 }, (_, i) => (
          <i key={i} style={{
            left: (i * 37.73 % 100) + "%",
            top: (i * i * 17.2 % 58) + "%",
            animationDelay: -i * 1.43 + "s",
            animationDuration: 3 + i % 5 + "s",
          }} />
        ))}
      </div>
    </div>
  );
}
