import type { Request, Response } from "express";
import { store } from "./store.js";
import { registry } from "./registry.js";
import { adapterFor, PROVIDERS, ProviderError } from "./providers/index.js";
import { buildTurns, estimateTokens } from "./context.js";
import { checkModel, latestLimit, noteFailure, noteLimit, noteRequest, noteSuccess, noteTokens } from "./limits.js";
import { setupSse, isAbort } from "./sse.js";
import type { Conversation, ModelDef } from "./types.js";

const MAX_BRIEF = 6_000;
const MAX_OUTPUT = 12_000;

const BUILDER_SYSTEM = `You are the build engine inside Constellation's App Builder.
Turn the user's brief — and the conversation context — into a single working application.

Hard rules:
- Output exactly ONE complete HTML document. Start with <!doctype html> and end with </html>.
- No markdown fences, no explanations before or after the document.
- Inline every style and script. No build step, no external CSS/JS, no imports.
- Use system font stacks, solid colours (no gradients), generous spacing, and a confident visual hierarchy.
- Make it responsive down to 360px, keyboard accessible, and genuinely interactive — buttons must work.
- Reuse real names, numbers, copy and decisions from the conversation when they are relevant.`;

interface BuildBody {
  conversationId?: string;
  brief?: string;
  modelKey?: string;
  attachments?: Array<{ type?: string; url?: string; name?: string }>;
}

function stripFences(text: string): string {
  let html = text.trim();
  const fenced = /```(?:html)?\s*([\s\S]*?)```/i.exec(html);
  if (fenced) html = fenced[1].trim();
  const start = html.search(/<!doctype html|<html/i);
  if (start > 0) html = html.slice(start);
  const end = html.lastIndexOf("</html>");
  if (end > 0) html = html.slice(0, end + 7);
  return html;
}

/** A single-file app with no visible markup renders as a blank page. Catch that early. */
function looksEmpty(html: string): boolean {
  const body = html.split(/<body[^>]*>/i)[1] ?? html.replace(/<head[\s\S]*?<\/head>/i, "");
  return !/<(div|main|section|header|article|h1|h2|p|button|form|input|canvas|svg|ul|ol|table|img)\b/i.test(body);
}

function titleFrom(brief: string): string {
  const cleaned = brief.replace(/\s+/g, " ").trim();
  const words = cleaned.split(" ").slice(0, 5).join(" ");
  if (!words) return "Untitled app";
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Scripted but genuinely interactive preview app, used before any key exists. */
function demoApp(brief: string): string {
  const title = escapeHtml(titleFrom(brief));
  const goal = escapeHtml(brief.replace(/\s+/g, " ").trim().slice(0, 180) || "A small, focused tool.");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${title}</title>
<style>
  :root {
    --paper: #f4f1e8;
    --ink: #14131a;
    --muted: #6d6a63;
    --line: #dcd7c9;
    --accent: #2f4bff;
    --accent-ink: #ffffff;
    --card: #fffdf6;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: var(--paper);
    color: var(--ink);
    font-family: ui-sans-serif, -apple-system, "Segoe UI", system-ui, sans-serif;
    line-height: 1.55;
    -webkit-font-smoothing: antialiased;
  }
  .shell { max-width: 940px; margin: 0 auto; padding: 28px 24px 64px; }
  header { display: flex; align-items: center; gap: 14px; padding-bottom: 22px; border-bottom: 1px solid var(--line); }
  .mark { width: 30px; height: 30px; border-radius: 9px; background: var(--accent); position: relative; flex: none; }
  .mark::after { content: ""; position: absolute; inset: 9px; border-radius: 3px; background: var(--paper); }
  .brand { font-weight: 650; letter-spacing: -0.02em; }
  .chip { margin-left: auto; font-size: 11px; text-transform: uppercase; letter-spacing: 0.14em; color: var(--muted); border: 1px solid var(--line); border-radius: 999px; padding: 5px 11px; background: var(--card); }
  h1 { font-size: clamp(34px, 6vw, 56px); line-height: 1.02; letter-spacing: -0.04em; margin: 44px 0 14px; max-width: 15ch; }
  h1 em { font-style: normal; color: var(--accent); }
  .lede { max-width: 46ch; color: var(--muted); font-size: 16px; margin: 0 0 28px; }
  .row { display: flex; gap: 10px; flex-wrap: wrap; }
  button { font: inherit; border-radius: 11px; padding: 11px 18px; border: 1px solid transparent; cursor: pointer; transition: transform .16s ease, background .16s ease; }
  button:active { transform: translateY(1px); }
  .primary { background: var(--accent); color: var(--accent-ink); font-weight: 600; }
  .primary:hover { background: #2439e0; }
  .ghost { background: transparent; border-color: var(--line); color: var(--ink); }
  .ghost:hover { background: var(--card); }
  .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; margin: 40px 0 8px; }
  .stat { background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 16px 18px; }
  .stat b { display: block; font-size: 24px; letter-spacing: -0.03em; font-variant-numeric: tabular-nums; }
  .stat span { font-size: 12px; color: var(--muted); }
  section { margin-top: 46px; }
  h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.16em; color: var(--muted); font-weight: 600; }
  ul.items { list-style: none; margin: 14px 0 0; padding: 0; border-top: 1px solid var(--line); }
  ul.items li { display: flex; align-items: center; gap: 12px; padding: 14px 4px; border-bottom: 1px solid var(--line); font-size: 15px; }
  ul.items li.done span { color: var(--muted); text-decoration: line-through; }
  .dot { width: 17px; height: 17px; border-radius: 6px; border: 1.5px solid var(--muted); flex: none; cursor: pointer; }
  li.done .dot { background: var(--accent); border-color: var(--accent); }
  .add { display: flex; gap: 8px; margin-top: 16px; }
  .add input { flex: 1; font: inherit; padding: 11px 14px; border-radius: 11px; border: 1px solid var(--line); background: var(--card); color: var(--ink); }
  .add input:focus { outline: 2px solid var(--accent); outline-offset: 1px; }
  footer { margin-top: 54px; padding-top: 18px; border-top: 1px solid var(--line); color: var(--muted); font-size: 12px; display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  @media (max-width: 620px) {
    .stats { grid-template-columns: 1fr; }
    h1 { margin-top: 32px; }
  }
</style>
</head>
<body>
  <div class="shell">
    <header>
      <div class="mark"></div>
      <div class="brand">${title}</div>
      <div class="chip">Preview build</div>
    </header>

    <h1>${title.split(" ").slice(0, 3).join(" ")}<br /><em>shipped in one file.</em></h1>
    <p class="lede">${goal}</p>
    <div class="row">
      <button class="primary" id="start">Start now</button>
      <button class="ghost" id="shuffle">Shuffle priorities</button>
    </div>

    <div class="stats">
      <div class="stat"><b id="count">3</b><span>open items</span></div>
      <div class="stat"><b>1</b><span>file, no build step</span></div>
      <div class="stat"><b>100%</b><span>yours to edit</span></div>
    </div>

    <section>
      <h2>Today</h2>
      <ul class="items" id="list">
        <li><span class="dot"></span><span>Define the single outcome that matters</span></li>
        <li><span class="dot"></span><span>Ship the smallest end-to-end slice</span></li>
        <li><span class="dot"></span><span>Write down what would change your mind</span></li>
      </ul>
      <form class="add" id="form">
        <input id="input" placeholder="Add a task…" aria-label="New task" />
        <button class="primary" type="submit">Add</button>
      </form>
    </section>

    <footer>
      <span>Built with Constellation · scripted preview</span>
      <span>Connect a provider key for a real build</span>
    </footer>
  </div>
<script>
  const list = document.getElementById('list');
  const count = document.getElementById('count');
  const sync = () => {
    count.textContent = String([...list.children].filter(li => !li.classList.contains('done')).length);
  };
  list.addEventListener('click', (event) => {
    const li = event.target.closest('li');
    if (!li) return;
    li.classList.toggle('done');
    sync();
  });
  document.getElementById('form').addEventListener('submit', (event) => {
    event.preventDefault();
    const input = document.getElementById('input');
    const value = input.value.trim();
    if (!value) return;
    const li = document.createElement('li');
    li.innerHTML = '<span class="dot"></span><span></span>';
    li.lastElementChild.textContent = value;
    list.appendChild(li);
    input.value = '';
    sync();
  });
  document.getElementById('start').addEventListener('click', () => {
    document.getElementById('input').focus();
  });
  document.getElementById('shuffle').addEventListener('click', () => {
    const cells = [...list.children];
    cells.sort(() => Math.random() - 0.5).forEach(li => list.appendChild(li));
  });
  sync();
</script>
</body>
</html>`;
}

export async function handleBuild(req: Request, res: Response): Promise<void> {
  const body = (req.body ?? {}) as BuildBody;
  const brief = String(body.brief ?? "").trim().slice(0, MAX_BRIEF);
  if (!brief) {
    res.status(400).json({ error: "brief is required" });
    return;
  }

  const convo = body.conversationId ? store.getConversation(body.conversationId) : undefined;
  const requested = body.modelKey ? registry.get(body.modelKey) : undefined;
  const usable = registry
    .models()
    .filter((m) => registry.isUsable(m.provider) && !latestLimit(m))
    .sort((a, b) => b.quality - a.quality);
  const model = requested && registry.isUsable(requested.provider) ? requested : usable[0];

  const { emit, close, aborted } = setupSse(res);

  try {
    if (!model) {
      const html = demoApp(brief + (convo?.title ? ` · thread: ${convo.title}` : ""));
      await streamChunks(html, (text) => emit({ type: "delta", text }), aborted);
      emit({
        type: "done",
        html,
        modelName: "Preview builder",
        demo: true,
        tokens: estimateTokens(html),
        latencyMs: 900,
      });
      return;
    }

    const pre = checkModel(model);
    if (pre.blocking && pre.limit) {
      emit({
        type: "limit",
        modelKey: model.key,
        modelName: model.name,
        resetAt: pre.limit.resetAt,
        message: pre.limit.message,
      });
      return;
    }

    emit({
      type: "meta",
      modelKey: model.key,
      modelName: model.name,
      providerName: PROVIDERS[model.provider].name,
      free: model.free,
    });

    const synthetic: Conversation = convo ?? {
      id: "builder",
      title: "App Builder",
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messages: [],
      modelKey: model.key,
      autoRoute: false,
    };
    const images = (body.attachments ?? [])
      .map((item) => (typeof item?.url === "string" ? item.url : ""))
      .filter((url) => /^data:image\//.test(url))
      .slice(0, 3);
    const canSee = model.input?.includes("image");
    const note = images.length && !canSee ? "\n\nA reference screenshot was attached, but this model cannot see images — work from the brief text." : "";
    const prompt = `Build this app:\n\n${brief}${note}\n\nReturn only the HTML document.`;
    const built = buildTurns(synthetic, model, { appendUser: prompt, systemExtra: BUILDER_SYSTEM });
    if (images.length && canSee) {
      const last = [...built.turns].reverse().find((turn) => turn.role === "user");
      if (last) last.images = images;
    }

    noteRequest(model);
    const started = Date.now();
    let text = "";

    try {
      await adapterFor(model.provider).chat({
        provider: model.provider,
        modelId: model.id,
        apiKey: store.getKey(model.provider)?.value ?? "",
        baseUrl: PROVIDERS[model.provider].baseUrl,
        messages: built.turns,
        signal: aborted,
        maxTokens: Math.min(model.maxOutput || 8_192, MAX_OUTPUT),
        temperature: 0.55,
        onDelta: (piece) => {
          text += piece;
          emit({ type: "delta", text: piece });
        },
        onReasoning: () => {},
        onToolCall: () => {},
        onUsage: (usage) => {
          const total = (usage.promptTokens ?? 0) + (usage.completionTokens ?? 0);
          if (total) noteTokens(model, total);
        },
        onHeaders: () => {},
      });
      noteSuccess(model.provider, Date.now() - started);
      const html = stripFences(text);
      emit({
        type: "done",
        html,
        code: text,
        modelKey: model.key,
        modelName: model.name,
        tokens: estimateTokens(text),
        latencyMs: Date.now() - started,
        incomplete: !/<\/html>/i.test(html) || looksEmpty(html),
      });
    } catch (error) {
      if (isAbort(error)) {
        const partial = stripFences(text);
        emit({
          type: "done",
          interrupted: true,
          html: partial,
          code: text,
          modelName: model.name,
          incomplete: true,
        });
        return;
      }
      const providerError =
        error instanceof ProviderError
          ? error
          : new ProviderError({ message: (error as Error).message, status: 500, isLimit: false });
      noteFailure(model.provider, providerError.message);
      if (providerError.isLimit) {
        const entry = noteLimit(model, {
          message: providerError.message,
          retryAfterMs: providerError.retryAfterMs,
          resetAt: providerError.resetAt,
          window: providerError.window,
          source: providerError.retryAfterMs || providerError.resetAt ? "header" : "body",
        });
        emit({
          type: "limit",
          modelKey: model.key,
          modelName: model.name,
          resetAt: entry.resetAt,
          message: entry.message,
        });
        return;
      }
      emit({ type: "error", message: providerError.message });
    }
  } catch (error) {
    if (!isAbort(error)) {
      console.error("[build]", error);
      emit({ type: "error", message: (error as Error).message || "Build failed" });
    }
  } finally {
    close();
    if (!res.writableEnded) res.end();
  }
}

async function streamChunks(
  text: string,
  emit: (chunk: string) => void,
  signal: AbortSignal,
  size = 56,
  delayMs = 3,
): Promise<void> {
  for (let i = 0; i < text.length; i += size) {
    if (signal.aborted) return;
    emit(text.slice(i, i + size));
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
}
