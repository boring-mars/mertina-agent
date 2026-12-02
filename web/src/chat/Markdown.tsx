import { memo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

import { CodeBlock } from "./CodeBlock";

/**
 * Model output as Markdown. Raw HTML is never rendered (no `rehype-raw`): a web page the
 * model read can inject HTML into its answer, and on the Gateway's own origin that would
 * bypass the only protection P0 has. `react-markdown`'s default URL filter stays on, so
 * `javascript:` links are dropped; external links open in a new tab without a referrer.
 */
const components: Components = {
  a: ({ href, children }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-primary underline underline-offset-2"
    >
      {children}
    </a>
  ),
  pre: ({ children }) => <>{children}</>,
  code: ({ className, children }) => {
    const language = /language-([\w+-]+)/.exec(className ?? "")?.[1];
    // Code contents arrive as plain strings (no raw HTML is parsed).
    const text = Array.isArray(children)
      ? children.filter((part) => typeof part === "string").join("")
      : typeof children === "string"
        ? children
        : "";
    // Fenced blocks end with a newline (or have a language); inline code has neither.
    if (language === undefined && !text.includes("\n")) {
      return (
        <code className="rounded bg-subtle px-1 py-px font-mono text-[0.88em]">{children}</code>
      );
    }
    return (
      <CodeBlock code={text.replace(/\n$/, "")} {...(language === undefined ? {} : { language })} />
    );
  },
  table: ({ children }) => (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-[13px]">{children}</table>
    </div>
  ),
  th: ({ children }) => (
    <th className="border border-border bg-subtle px-3 py-1.5 text-left font-medium">{children}</th>
  ),
  td: ({ children }) => <td className="border border-border px-3 py-1.5 align-top">{children}</td>,
};

export const Markdown = memo(function Markdown({ text }: { readonly text: string }) {
  return (
    <div className="prose-mertina">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {text}
      </ReactMarkdown>
    </div>
  );
});
