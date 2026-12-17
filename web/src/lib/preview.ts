/**
 * Preview documents are third-party HTML: they bring their own colours.
 *
 * The preview has an explicit theme preference:
 *
 * - `auto`  — the preview follows the workspace: ink in the dark theme, bone in
 *             the light one.
 * - `dark`  — force an ink preview.
 * - `light` — force a bone preview.
 *
 * When the app's own palette already matches the requested theme (or it paints
 * no background at all), nothing is repainted. When it does not match, the
 * document is flipped with an invert + hue-rotate filter so a light app reads
 * as a dark one (and the reverse) while photographs and artwork keep their
 * tones. That is an emulation, not a rewrite — the app's own CSS is untouched,
 * and switching the control back to `auto`/its own theme shows the real thing.
 */

export type PreviewTheme = "auto" | "dark" | "light";
export type PreviewMode = "dark" | "light";

export function resolvePreviewTheme(preference: PreviewTheme, workspace: PreviewMode): PreviewMode {
  return preference === "auto" ? workspace : preference;
}

export function previewDoc(
  html: string,
  preference: PreviewTheme,
  workspace: PreviewMode,
  opts: { bridge?: boolean } = {},
): string {
  if (!html.trim()) return html;

  const target = resolvePreviewTheme(preference, workspace);
  const declared = declaredBackgroundMode(html);

  let out: string;
  // Nothing painted: let the themed frame show through with matching defaults.
  if (!declared) {
    out = inject(
      html,
      `html{color-scheme:${target};background:transparent}` + `html,body{background:transparent}`,
    );
  } else if (declared === target) {
    // The app already lives in the requested theme — leave it exactly as built.
    out = inject(html, `html{color-scheme:${target}}`);
  } else {
    // Mismatch: emulate the other theme without touching the app's CSS.
    out = inject(
      html,
      `html{color-scheme:${target};background:transparent;filter:invert(1) hue-rotate(180deg)}` +
        `img,video,canvas,picture,svg image{filter:invert(1) hue-rotate(180deg)}`,
    );
  }
  return opts.bridge ? injectBridge(out) : out;
}

const BRIDGE_SCRIPT = `<script data-constellation-bridge>(function(){try{var send=function(level,args){try{var text=Array.prototype.map.call(args,function(a){if(typeof a==="string")return a;if(a instanceof Error)return a.name+": "+a.message;try{return JSON.stringify(a);}catch(e){return String(a);}}).join(" ");parent.postMessage({source:"constellation-preview",level:level,text:text.slice(0,1200)},"*");}catch(e){}};["log","info","warn","error","debug"].forEach(function(level){var original=console[level];console[level]=function(){send(level,arguments);try{original.apply(console,arguments);}catch(e){}};});window.addEventListener("error",function(e){send("error",[e.message||"Script error",e.filename?e.filename+":"+e.lineno:""]);});window.addEventListener("unhandledrejection",function(e){send("error",["Unhandled rejection",e.reason]);});}catch(e){}})();</script>`

function injectBridge(html: string): string {
  // Install before the app's own scripts so early logs and boot errors are captured.
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (match) => `${match}${BRIDGE_SCRIPT}`);
  if (/<html[^>]*>/i.test(html)) return html.replace(/<html[^>]*>/i, (match) => `${match}${BRIDGE_SCRIPT}`);
  if (/<\/body>/i.test(html)) return html.replace(/<\/body>/i, () => `${BRIDGE_SCRIPT}</body>`);
  if (/<\/html>/i.test(html)) return html.replace(/<\/html>/i, () => `${BRIDGE_SCRIPT}</html>`);
  return `${BRIDGE_SCRIPT}${html}`;
}

function inject(html: string, css: string): string {
  const tag = `<style data-constellation-preview>${css}</style>`;
  if (/<\/head>/i.test(html)) return html.replace(/<\/head>/i, () => `${tag}</head>`);
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (match) => `${match}${tag}`);
  if (/<html[^>]*>/i.test(html)) return html.replace(/<html[^>]*>/i, (match) => `${match}<head>${tag}</head>`);
  return `${tag}${html}`;
}

/** Luminance of the page background, or `null` when the document declares none. */
function declaredBackgroundMode(html: string): PreviewMode | null {
  const vars = new Map<string, string>();
  const candidates: string[] = [];

  const styleBlocks = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((match) => match[1] ?? "");
  for (const css of styleBlocks) {
    for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selector = (rule[1] ?? "").toLowerCase();
      const body = rule[2] ?? "";
      for (const variable of body.matchAll(/(--[a-z0-9-_]+)\s*:\s*([^;]+)/gi)) {
        vars.set((variable[1] ?? "").toLowerCase(), (variable[2] ?? "").trim());
      }
      if (!/(?:^|[\s,>])(?:html|body|:root)(?:$|[\s,{:[.#])/.test(selector)) continue;
      const background = body.match(/(?:^|[;\s])background(?:-color|-image)?\s*:\s*([^;]+)/i);
      if (background) candidates.push((background[1] ?? "").trim());
    }
  }

  // Inline styles win over stylesheet rules, so they are checked first.
  const inline = [...html.matchAll(/<(?:html|body)\b[^>]*\bstyle\s*=\s*["']([^"']+)["'][^>]*>/gi)].map(
    (match) => match[1] ?? "",
  );
  for (const style of inline) {
    const background = style.match(/(?:^|[;\s])background(?:-color|-image)?\s*:\s*([^;]+)/i);
    if (background) candidates.push((background[1] ?? "").trim());
  }

  for (let index = candidates.length - 1; index >= 0; index -= 1) {
    const mode = classifyColor(candidates[index] ?? "", vars, 0);
    if (mode) return mode;
  }
  return null;
}

function classifyColor(value: string, vars: Map<string, string>, depth: number): PreviewMode | null {
  const text = value.trim();
  if (!text || depth > 4) return null;
  if (/^transparent$/i.test(text)) return null;

  const variable = text.match(/^var\(\s*(--[a-z0-9-_]+)\s*(?:,\s*(.+))?\)$/i);
  if (variable) {
    const name = (variable[1] ?? "").toLowerCase();
    const fallback = variable[2]?.trim();
    if (vars.has(name)) return classifyColor(vars.get(name) ?? "", vars, depth + 1);
    return fallback ? classifyColor(fallback, vars, depth + 1) : null;
  }

  const rgb = text.match(/rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)/i);
  if (rgb) {
    const alpha = rgb[4];
    if (alpha !== undefined) {
      const value = alpha.endsWith("%") ? Number.parseFloat(alpha) / 100 : Number.parseFloat(alpha);
      if (value === 0) return null;
    }
    return luminance(Number(rgb[1]), Number(rgb[2]), Number(rgb[3])) >= 0.45 ? "light" : "dark";
  }

  const hex = text.match(/#([0-9a-f]{3,8})\b/i);
  if (hex) {
    let digits = hex[1] ?? "";
    if (digits.length === 3 || digits.length === 4) digits = [...digits.slice(0, 3)].map((ch) => ch + ch).join("");
    const r = Number.parseInt(digits.slice(0, 2), 16);
    const g = Number.parseInt(digits.slice(2, 4), 16);
    const b = Number.parseInt(digits.slice(4, 6), 16);
    return luminance(r, g, b) >= 0.45 ? "light" : "dark";
  }

  if (/(?:^|\s)(?:white|ivory|snow)$/i.test(text)) return "light";
  if (/(?:^|\s)(?:black|midnight|navy)$/i.test(text)) return "dark";
  return null;
}

function luminance(red: number, green: number, blue: number): number {
  return (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
}
