import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import gamebananaServiceIcon from "assets/icons/services/gamebanana.webp";
import { getGameBananaModName } from "core/native/gamebanana/modProfile";
import { ServiceIcon } from "features/browse/mod-details/FilePicker";
import {
  gameBananaModId,
  openExternalLink,
  safeExternalUrl,
} from "features/browse/mod-details/modDetailsUtils";

interface FormattedDescriptionProps {
  html: string;
  onSelectMod: (modId: number) => void;
}

function DescriptionLink({
  href,
  children,
  onSelectMod,
}: {
  href: string;
  children: ReactNode;
  onSelectMod: (modId: number) => void;
}) {
  const modId = gameBananaModId(href);
  const [resolvedName, setResolvedName] = useState<{
    modId: number;
    name: string;
  }>();
  const [failedModId, setFailedModId] = useState<number>();
  const modName =
    resolvedName && resolvedName.modId === modId
      ? resolvedName.name
      : undefined;

  useEffect(() => {
    if (!modId) return;
    let active = true;
    void getGameBananaModName(modId)
      .then((name) => {
        if (active) setResolvedName({ modId, name });
      })
      .catch(() => {
        if (active) setFailedModId(modId);
      });
    return () => {
      active = false;
    };
  }, [modId]);

  if (modId && failedModId !== modId) {
    return (
      <a
        href={href}
        onClick={(event) => {
          event.preventDefault();
          onSelectMod(modId);
        }}
        title={modName ?? href}
        className="inline-flex max-w-[18rem] translate-y-[-0.0625rem] items-center gap-[0.25rem] rounded-[0.25rem] bg-[var(--wb-bg-control)] px-[0.375rem] py-[0.125rem] align-middle text-[var(--wb-accent)] no-underline transition-colors hover:bg-[var(--wb-bg-control-hover)]"
      >
        <ServiceIcon src={gamebananaServiceIcon} selected />
        <span className="truncate">{modName ?? children}</span>
      </a>
    );
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(event) => openExternalLink(event, href)}
      className="text-[var(--wb-accent)] underline decoration-[var(--wb-accent-muted)] underline-offset-2"
    >
      {children}
    </a>
  );
}

export function FormattedDescription({
  html,
  onSelectMod,
}: FormattedDescriptionProps) {
  const content = useMemo(() => {
    if (typeof DOMParser === "undefined") {
      return html.replace(/<[^>]*>/g, " ");
    }
    const document = new DOMParser().parseFromString(html, "text/html");
    const renderNode = (node: Node, key: string): ReactNode => {
      if (node.nodeType === Node.TEXT_NODE) return node.textContent;
      if (!(node instanceof HTMLElement)) return null;
      const children = Array.from(node.childNodes).map((child, index) =>
        renderNode(child, `${key}-${index}`),
      );
      const tag = node.tagName.toLowerCase();
      if (tag === "a") {
        const href = safeExternalUrl(node.getAttribute("href") ?? "");
        return href ? (
          <DescriptionLink key={key} href={href} onSelectMod={onSelectMod}>
            {children}
          </DescriptionLink>
        ) : (
          <span key={key}>{children}</span>
        );
      }
      switch (tag) {
        case "p":
          return (
            <p key={key} className="mb-[0.875rem] last:mb-0">
              {children}
            </p>
          );
        case "br":
          return <br key={key} />;
        case "strong":
        case "b":
          return (
            <strong key={key} className="font-semibold">
              {children}
            </strong>
          );
        case "em":
        case "i":
          return <em key={key}>{children}</em>;
        case "ul":
          return (
            <ul
              key={key}
              className="mb-[0.875rem] list-disc space-y-[0.375rem] pl-[1.5rem]"
            >
              {children}
            </ul>
          );
        case "ol":
          return (
            <ol
              key={key}
              className="mb-[0.875rem] list-decimal space-y-[0.375rem] pl-[1.5rem]"
            >
              {children}
            </ol>
          );
        case "li":
          return <li key={key}>{children}</li>;
        case "h1":
        case "h2":
        case "h3":
          return (
            <h3
              key={key}
              className="mb-[0.625rem] mt-[1rem] text-[1.125rem] uppercase tracking-[0.04em]"
            >
              {children}
            </h3>
          );
        case "blockquote":
          return (
            <blockquote
              key={key}
              className="my-[0.75rem] border-l-2 border-[var(--wb-border-subtle)] pl-[1rem] text-[var(--wb-text-muted)]"
            >
              {children}
            </blockquote>
          );
        default:
          return <span key={key}>{children}</span>;
      }
    };
    return Array.from(document.body.childNodes).map((node, index) =>
      renderNode(node, `description-${index}`),
    );
  }, [html, onSelectMod]);

  return (
    <div className="wb-font-inconsolata text-[0.9375rem] leading-[1.65] text-[var(--wb-text-primary)]">
      {content}
    </div>
  );
}
