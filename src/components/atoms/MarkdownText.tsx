import ReactMarkdown from "react-markdown";
import type { Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { openUrl } from "@tauri-apps/plugin-opener";

interface MarkdownTextProps {
  content: string;
  className?: string;
}

function safeHref(href?: string): string | undefined {
  if (!href) return undefined;
  try {
    const parsed = new URL(href);
    return parsed.protocol === "https:" || parsed.protocol === "http:"
      ? parsed.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

const markdownComponents: Components = {
  h1: ({ children }) => (
    <h1 className="text-[0.95rem] font-semibold text-[var(--wb-text-primary)]">
      {children}
    </h1>
  ),
  h2: ({ children }) => (
    <h2 className="text-[0.875rem] font-semibold text-[var(--wb-text-primary)]">
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 className="text-[0.8rem] font-semibold text-[var(--wb-text-primary)]">
      {children}
    </h3>
  ),
  h4: ({ children }) => (
    <h4 className="text-[0.75rem] font-semibold text-[var(--wb-text-primary)]">
      {children}
    </h4>
  ),
  h5: ({ children }) => (
    <h5 className="text-[0.75rem] font-semibold text-[var(--wb-text-primary)]">
      {children}
    </h5>
  ),
  h6: ({ children }) => (
    <h6 className="text-[0.75rem] font-semibold text-[var(--wb-text-muted)]">
      {children}
    </h6>
  ),
  p: ({ children }) => <p className="leading-[1.45]">{children}</p>,
  ul: ({ children }) => (
    <ul className="flex list-disc flex-col gap-[0.125rem] pl-[1.125rem]">
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className="flex list-decimal flex-col gap-[0.125rem] pl-[1.25rem]">
      {children}
    </ol>
  ),
  li: ({ children }) => <li className="leading-[1.4]">{children}</li>,
  blockquote: ({ children }) => (
    <blockquote className="border-l-2 border-[var(--wb-border-subtle)] pl-[0.625rem] text-[var(--wb-text-muted)]">
      {children}
    </blockquote>
  ),
  hr: () => (
    <hr className="my-[0.25rem] border-0 border-t border-[var(--wb-border-subtle)]" />
  ),
  strong: ({ children }) => (
    <strong className="font-semibold text-[var(--wb-text-primary)]">
      {children}
    </strong>
  ),
  em: ({ children }) => <em className="italic">{children}</em>,
  del: ({ children }) => (
    <del className="text-[var(--wb-text-muted)] line-through">{children}</del>
  ),
  pre: ({ children }) => (
    <pre className="overflow-x-auto rounded-[0.25rem] bg-[var(--wb-bg-control)] p-[0.5rem] font-[var(--wb-font-mono)] text-[0.7rem] leading-[1.4] text-[var(--wb-text-primary)]">
      {children}
    </pre>
  ),
  code: ({ className, children }) =>
    className ? (
      <code className={className}>{children}</code>
    ) : (
      <code className="rounded-[0.25rem] bg-[var(--wb-bg-control)] px-[0.25rem] py-[0.0625rem] font-[var(--wb-font-mono)] text-[0.92em] text-[var(--wb-text-primary)]">
        {children}
      </code>
    ),
  a: ({ href, children }) => {
    const safe = safeHref(href);
    if (!safe) return <span>{children}</span>;
    return (
      <button
        type="button"
        onClick={() => void openUrl(safe).catch(() => undefined)}
        className="cursor-pointer border-0 bg-transparent p-0 text-left text-[var(--wb-accent)] underline underline-offset-2 hover:opacity-85"
      >
        {children}
      </button>
    );
  },
  table: ({ children }) => (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-[0.7rem]">
        {children}
      </table>
    </div>
  ),
  th: ({ children }) => (
    <th className="border-b border-[var(--wb-border-subtle)] px-[0.375rem] py-[0.25rem] font-semibold text-[var(--wb-text-primary)]">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="border-b border-[var(--wb-border-subtle)] px-[0.375rem] py-[0.25rem]">
      {children}
    </td>
  ),
};

export function MarkdownText({ content, className = "" }: MarkdownTextProps) {
  return (
    <div
      className={`flex flex-col gap-[0.375rem] break-words text-[0.75rem] leading-[1.45] text-[var(--wb-text-primary)] ${className}`}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={markdownComponents}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
