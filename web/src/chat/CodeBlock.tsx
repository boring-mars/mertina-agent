import { useEffect, useState, type CSSProperties } from "react";
import type { ThemedToken } from "shiki/core";

import { copy } from "@/app/copy";

import { CopyButton } from "./CopyButton";
import { highlight, languageOf } from "./highlight";

/**
 * A fenced code block. It shows plain text at once and swaps in highlighted tokens when
 * the highlighter has loaded, at the same size, so the layout does not jump.
 */
export function CodeBlock({
  code,
  language,
}: {
  readonly code: string;
  readonly language?: string;
}) {
  const resolved = languageOf(language);
  const [tokens, setTokens] = useState<{ code: string; lines: ThemedToken[][] } | null>(null);

  useEffect(() => {
    if (resolved === null) {
      return;
    }
    let cancelled = false;
    // Streaming text changes the code often; highlight once it stops for a moment.
    const timer = setTimeout(() => {
      highlight(code, resolved).then(
        (lines) => {
          if (!cancelled && lines !== null) {
            setTokens({ code, lines });
          }
        },
        () => undefined,
      );
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [code, resolved]);

  const current = tokens?.code === code ? tokens.lines : null;
  return (
    <div className="overflow-hidden rounded-[10px] border border-border bg-code">
      <div className="flex items-center justify-between bg-code-head px-3 py-1.5 font-mono text-[11.5px] text-faint">
        <span>{language ?? "text"}</span>
        <CopyButton text={code} label={copy.chat.copy} className="text-primary" />
      </div>
      <pre className="overflow-x-auto px-3.5 py-3 font-mono text-[12.5px] leading-relaxed">
        <code>
          {current === null
            ? code
            : current.map((line, index) => (
                <span key={index} className="block min-h-[1lh]">
                  {line.map((token, position) => (
                    <span
                      key={position}
                      className="shiki-token"
                      style={token.htmlStyle as CSSProperties | undefined}
                    >
                      {token.content}
                    </span>
                  ))}
                </span>
              ))}
        </code>
      </pre>
    </div>
  );
}
