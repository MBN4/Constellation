import { memo, useRef, useState, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import { Check, Copy } from "lucide-react";
import { copyText } from "@/lib/utils";

function CodeBlock({ children, lang }: { children: ReactNode; lang?: string }) {
  const ref = useRef<HTMLPreElement>(null);
  const [copied, setCopied] = useState(false);

  const onCopy = async () => {
    const text = ref.current?.innerText ?? "";
    if (await copyText(text)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    }
  };

  return (
    <div className="group/code relative my-4 overflow-hidden rounded-xl border border-overlay/7 bg-surface-0">
      <div className="flex items-center justify-between border-b border-overlay/5 px-3.5 py-1.5">
        <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-500">
          {lang || "code"}
        </span>
        <button
          onClick={onCopy}
          className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] text-zinc-500 opacity-0 transition hover:bg-overlay/5 hover:text-zinc-200 group-hover/code:opacity-100"
          aria-label="Copy code"
        >
          {copied ? <Check size={11} /> : <Copy size={11} />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre ref={ref} className="!my-0 !rounded-none !border-0 !bg-transparent">
        {children}
      </pre>
    </div>
  );
}

export const Markdown = memo(function Markdown({ content }: { content: string }) {
  return (
    <div className="md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[rehypeHighlight, { detect: false, ignoreMissing: true }]]}
        components={{
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer noopener">
              {children}
            </a>
          ),
          pre: ({ children }) => {
            const child = Array.isArray(children) ? children[0] : children;
            const props = (child as { props?: { className?: string } })?.props;
            const lang = /language-([\w+-]+)/.exec(props?.className ?? "")?.[1];
            return <CodeBlock lang={lang}>{children}</CodeBlock>;
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
});
