import type { ToolSpec } from "./providers/index.js";

/** Tiny recursive-descent calculator — no eval, no prototype access. */
function calculate(expression: string): number {
  const tokens = expression.replace(/\s+/g, "").match(/(\d+\.?\d*|\.\d+|[+\-*/%^()]|sqrt|sin|cos|tan|log|ln|abs|pi|e)/gi);
  if (!tokens) throw new Error("Empty expression");
  let i = 0;

  const peek = () => tokens[i];
  const eat = (value: string) => {
    if (peek()?.toLowerCase() === value) {
      i += 1;
      return true;
    }
    return false;
  };

  const parseExpr = (): number => {
    let value = parseTerm();
    for (;;) {
      if (eat("+")) value += parseTerm();
      else if (eat("-")) value -= parseTerm();
      else return value;
    }
  };
  const parseTerm = (): number => {
    let value = parseFactor();
    for (;;) {
      if (eat("*")) value *= parseFactor();
      else if (eat("/")) value /= parseFactor();
      else if (eat("%")) value %= parseFactor();
      else return value;
    }
  };
  const parseFactor = (): number => {
    const base = parseUnary();
    if (eat("^")) return base ** parseFactor();
    return base;
  };
  const parseUnary = (): number => {
    if (eat("-")) return -parseUnary();
    if (eat("+")) return parseUnary();
    return parsePrimary();
  };
  const parsePrimary = (): number => {
    const token = tokens[i];
    if (!token) throw new Error("Unexpected end of expression");
    if (eat("(")) {
      const value = parseExpr();
      if (!eat(")")) throw new Error("Missing closing parenthesis");
      return value;
    }
    const fn = token.toLowerCase();
    if (["sqrt", "sin", "cos", "tan", "log", "ln", "abs"].includes(fn)) {
      i += 1;
      if (eat("(")) {
        const arg = parseExpr();
        if (!eat(")")) throw new Error("Missing closing parenthesis");
        return applyFn(fn, arg);
      }
      return applyFn(fn, parseUnary());
    }
    if (fn === "pi") {
      i += 1;
      return Math.PI;
    }
    if (fn === "e") {
      i += 1;
      return Math.E;
    }
    if (/^(\d+\.?\d*|\.\d+)$/.test(token)) {
      i += 1;
      return Number(token);
    }
    throw new Error(`Unexpected token "${token}"`);
  };

  const value = parseExpr();
  if (i !== tokens.length) throw new Error("Unexpected trailing input");
  if (!Number.isFinite(value)) throw new Error("Result is not finite");
  return value;
}

function applyFn(fn: string, arg: number): number {
  switch (fn) {
    case "sqrt":
      return Math.sqrt(arg);
    case "sin":
      return Math.sin(arg);
    case "cos":
      return Math.cos(arg);
    case "tan":
      return Math.tan(arg);
    case "log":
      return Math.log10(arg);
    case "ln":
      return Math.log(arg);
    case "abs":
      return Math.abs(arg);
    default:
      throw new Error("Unknown function");
  }
}

function blockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return true;
  if (host === "::1" || host === "::" || host === "0.0.0.0") return true;
  if (/^(fc|fd|fe8|fe9|fea|feb)/.test(host)) return true; // IPv6 unique-local / link-local
  if (/^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host)) return true;
  if (/^169\.254\./.test(host)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return true;
  if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host)) return true;
  return false;
}

function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
    .replace(/<footer[\s\S]*?<\/footer>/gi, " ")
    .replace(/<\/(p|div|li|h[1-6]|tr|br)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function webFetch(url: string, signal?: AbortSignal): Promise<string> {
  let current: URL;
  try {
    current = new URL(url);
  } catch {
    throw new Error("Invalid URL");
  }
  const combined = signal
    ? AbortSignal.any([signal, AbortSignal.timeout(12_000)])
    : AbortSignal.timeout(12_000);

  for (let hop = 0; hop < 5; hop += 1) {
    if (!/^https?:$/.test(current.protocol)) throw new Error("Only http(s) URLs are allowed");
    if (blockedHost(current.hostname)) throw new Error("Blocked host for safety");
    const res = await fetch(current.toString(), {
      headers: { "User-Agent": "ConstellationAI/1.0 (+local workspace)", Accept: "text/html,text/plain,application/json" },
      signal: combined,
      redirect: "manual",
    });
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const location = res.headers.get("location");
      await res.body?.cancel().catch(() => {});
      if (!location) throw new Error("Redirect without a Location header");
      current = new URL(location, current);
      continue;
    }
    if (!res.ok) throw new Error(`Fetch failed with HTTP ${res.status}`);
    const declared = Number(res.headers.get("content-length") ?? 0);
    if (declared > 4_000_000) throw new Error("Response is too large (over 4 MB)");
    const type = res.headers.get("content-type") ?? "";
    const raw = await res.text();
    const text = type.includes("html") ? htmlToText(raw) : raw;
    return `${current.toString()}\n\n${text.slice(0, 8_000)}${text.length > 8_000 ? "\n\n[truncated]" : ""}`;
  }
  throw new Error("Too many redirects");
}

async function wikipedia(query: string, signal?: AbortSignal): Promise<string> {
  const endpoint = new URL("https://en.wikipedia.org/w/api.php");
  endpoint.searchParams.set("action", "query");
  endpoint.searchParams.set("generator", "search");
  endpoint.searchParams.set("gsrsearch", query);
  endpoint.searchParams.set("gsrlimit", "3");
  endpoint.searchParams.set("prop", "extracts");
  endpoint.searchParams.set("exintro", "1");
  endpoint.searchParams.set("explaintext", "1");
  endpoint.searchParams.set("format", "json");
  endpoint.searchParams.set("origin", "*");
  const res = await fetch(endpoint, { signal: signal ?? AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`Wikipedia search failed (HTTP ${res.status})`);
  const json = (await res.json()) as { query?: { pages?: Record<string, { title: string; extract?: string }> } };
  const pages = Object.values(json.query?.pages ?? {});
  if (!pages.length) return `No Wikipedia results for "${query}".`;
  return pages
    .map((page) => `## ${page.title}\n${(page.extract ?? "").slice(0, 1_400)}`)
    .join("\n\n");
}

export const TOOLS: Array<ToolSpec & { run: (args: Record<string, unknown>, signal?: AbortSignal) => Promise<string> }> = [
  {
    name: "calculate",
    description: "Evaluate a mathematical expression. Supports + - * / % ^, parentheses, sqrt, sin, cos, tan, log, ln, abs, pi, e.",
    parameters: {
      type: "object",
      properties: { expression: { type: "string", description: "Expression, e.g. (1234*0.18)+sqrt(81)" } },
      required: ["expression"],
    },
    async run(args) {
      const expression = String(args.expression ?? "");
      if (expression.length > 500) throw new Error("Expression too long");
      return `${expression} = ${calculate(expression)}`;
    },
  },
  {
    name: "current_time",
    description: "Get the current date and time, optionally in a specific IANA timezone (e.g. Asia/Kolkata).",
    parameters: {
      type: "object",
      properties: { timezone: { type: "string", description: "IANA timezone; defaults to the server's timezone" } },
    },
    async run(args) {
      const tz = typeof args.timezone === "string" && args.timezone ? args.timezone : Intl.DateTimeFormat().resolvedOptions().timeZone;
      try {
        return new Intl.DateTimeFormat("en-US", {
          timeZone: tz,
          dateStyle: "full",
          timeStyle: "long",
        }).format(new Date());
      } catch {
        throw new Error(`Unknown timezone "${tz}"`);
      }
    },
  },
  {
    name: "web_fetch",
    description: "Fetch a public http(s) page or JSON endpoint and return its readable text. Private/local addresses are blocked.",
    parameters: {
      type: "object",
      properties: { url: { type: "string", description: "Public URL to read" } },
      required: ["url"],
    },
    async run(args, signal) {
      return webFetch(String(args.url ?? ""), signal);
    },
  },
  {
    name: "wikipedia",
    description: "Look up encyclopedic background on a topic via Wikipedia. Good for facts, people, places, history.",
    parameters: {
      type: "object",
      properties: { query: { type: "string", description: "Search phrase" } },
      required: ["query"],
    },
    async run(args, signal) {
      return wikipedia(String(args.query ?? ""), signal);
    },
  },
];

export function toolSpecs(): ToolSpec[] {
  return TOOLS.map(({ name, description, parameters }) => ({ name, description, parameters }));
}

export async function runTool(name: string, args: string, signal?: AbortSignal): Promise<string> {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) return `Unknown tool "${name}". Available: ${TOOLS.map((t) => t.name).join(", ")}`;
  let parsed: Record<string, unknown> = {};
  try {
    parsed = args ? (JSON.parse(args) as Record<string, unknown>) : {};
  } catch {
    return `Tool arguments were not valid JSON: ${args.slice(0, 200)}`;
  }
  try {
    const result = await tool.run(parsed, signal);
    return result.slice(0, 12_000);
  } catch (error) {
    return `Tool error: ${(error as Error).message}`;
  }
}
