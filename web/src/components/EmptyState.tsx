import { BookOpen, Bug, Code2, Columns3, KeyRound } from "lucide-react";
import { useApp } from "@/lib/store";

const suggestions = [
  { icon: Code2, title: "Build an interface", prompt: "Build a single-file HTML dashboard for tracking my reading list with filters and progress bars." },
  { icon: Columns3, title: "Compare tools", prompt: "Compare SQLite, DuckDB and Postgres for an analytics project. Which would you recommend and why?" },
  { icon: BookOpen, title: "Learn a concept", prompt: "Explain transformer attention from intuition to math, with a small worked example." },
  { icon: Bug, title: "Debug code", prompt: "My React component keeps re-rendering in production. Help me isolate the cause." },
];

export function EmptyState() {
  const models = useApp(s => s.models);
  const providers = useApp(s => s.providers);
  const setModal = useApp(s => s.setModal);
  return (
    <section className="welcome">
      <img src="/helix.svg" alt="" width="66" height="66" />
      <h1>What’s on your <em>mind?</em></h1>
      <button onClick={() => setModal("models")}>
        Explore {models.filter(m => m.free).length} free models across {providers.length} providers
      </button>
      {!providers.some(p => p.usable) && (
        <button className="mx-auto mt-2 flex items-center gap-2" onClick={() => setModal("settings")}>
          <KeyRound size={13} /> Preview mode · Connect a provider
        </button>
      )}
    </section>
  );
}

export function Starters() {
  const setDraft = useApp(s => s.setDraft);
  return (
    <div className="starters">
      {suggestions.map(({icon: Icon, title, prompt}, i) => (
        <button key={title} style={{animationDelay: 130 + i * 60 + "ms"}} onClick={() => {
          setDraft(prompt);
          document.getElementById("composer-input")?.focus();
        }}>
          <Icon size={16} /> {title}
        </button>
      ))}
    </div>
  );
}
