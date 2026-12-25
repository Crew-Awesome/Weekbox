import { memo, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { EngineInstance } from "core/native/engines/engineService";
import { useAnchoredMenu } from "components/molecules/useAnchoredMenu";
import { buttonClass } from "features/library/engines/engineUi";

function MenuActionIcon({ action }: { action: string }) {
  const common = "h-[1.125rem] w-[1.125rem] flex-none";
  if (action === "launch")
    return (
      <svg
        className={common}
        viewBox="0 0 16 16"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M4 2.8c0-.6.65-.96 1.15-.64l7 4.4a.75.75 0 0 1 0 1.27l-7 4.4A.75.75 0 0 1 4 11.6V2.8Z" />
      </svg>
    );
  if (action === "stop")
    return (
      <svg
        className={common}
        viewBox="0 0 16 16"
        fill="currentColor"
        aria-hidden="true"
      >
        <rect x="3" y="3" width="10" height="10" rx="1.5" />
      </svg>
    );
  if (action === "rename")
    return (
      <svg
        className={common}
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="m9.8 3.2 3 3M3 13l2.8-.6 7.6-7.6a1.4 1.4 0 0 0-2-2l-7.6 7.6L3 13Z" />
      </svg>
    );
  if (action === "icon")
    return (
      <svg
        className={common}
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect x="2" y="2.5" width="12" height="11" rx="1.5" />
        <circle cx="5.2" cy="5.6" r="1" />
        <path d="m3 11 3.2-3 2.2 2 1.7-1.5 2.9 2.7" />
      </svg>
    );
  if (action === "duplicate")
    return (
      <svg
        className={common}
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        aria-hidden="true"
      >
        <rect x="5" y="5" width="8" height="8" rx="1.2" />
        <path d="M10.5 5V3.8A1.3 1.3 0 0 0 9.2 2.5H3.8a1.3 1.3 0 0 0-1.3 1.3v5.4a1.3 1.3 0 0 0 1.3 1.3H5" />
      </svg>
    );
  if (action === "folder")
    return (
      <svg
        className={common}
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M1.8 4.2A1.2 1.2 0 0 1 3 3h3l1.3 1.5H13a1.2 1.2 0 0 1 1.2 1.2v6.1A1.2 1.2 0 0 1 13 13H3a1.2 1.2 0 0 1-1.2-1.2V4.2Z" />
      </svg>
    );
  if (action === "notes")
    return (
      <svg
        className={common}
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <path d="M4 2.5h5l3 3v8H4zM9 2.8v3h2.8M6 8h4M6 10.5h4" />
      </svg>
    );
  return (
    <svg
      className={common}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2.5 4.5h11M6 4.5V3h4v1.5m2.3 0-.5 8.2H4.2l-.5-8.2M6.5 7v3.5M9.5 7v3.5" />
    </svg>
  );
}

interface EngineInstanceContextMenuProps {
  instance: EngineInstance;
  open: boolean;
  running: boolean;
  onToggle: (id: string) => void;
  onAction: (action: string, instance: EngineInstance) => void;
}

export const EngineInstanceContextMenu = memo(
  function EngineInstanceContextMenu({
    instance,
    open,
    running,
    onToggle,
    onAction,
  }: EngineInstanceContextMenuProps) {
    const { t } = useTranslation();
    const anchorRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const menuStyle = useAnchoredMenu({
      open,
      anchorRef,
      menuRef,
      align: "end",
    });
    const actions: Array<[string, string]> = [
      [
        running ? "stop" : "launch",
        t(running ? "library.actions.stop" : "library.actions.launch"),
      ],
      ...(instance.missing
        ? [
            ["repair", t("library.actions.locateInstallation")] as [
              string,
              string,
            ],
          ]
        : []),
      ["rename", t("engines.menu.rename")],
      ["icon", t("engines.menu.changeIcon")],
      ["duplicate", t("engines.menu.duplicate")],
      ["folder", t("library.actions.openFolder")],
      ["notes", t("engines.releaseNotesTitle")],
      ["uninstall", t("library.actions.uninstall")],
    ];

    return (
      <>
        <button
          ref={anchorRef}
          type="button"
          aria-label={t("engines.manageInstance", { name: instance.name })}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={(event) => {
            event.stopPropagation();
            onToggle(instance.id);
          }}
          className={`${buttonClass(true)} px-[0.5rem]`}
        >
          <svg
            className="h-5 w-5"
            viewBox="0 0 20 20"
            fill="currentColor"
            aria-hidden="true"
          >
            <circle cx="4" cy="10" r="1.4" />
            <circle cx="10" cy="10" r="1.4" />
            <circle cx="16" cy="10" r="1.4" />
          </svg>
        </button>
        {open && (
          <div
            ref={menuRef}
            style={menuStyle}
            role="menu"
            className="z-20 flex w-[12rem] flex-col overflow-y-auto rounded-[0.5rem] bg-[var(--wb-bg-surface-hover)] p-[0.25rem]"
          >
            {actions.map(([action, label]) => (
              <button
                type="button"
                role="menuitem"
                key={action}
                disabled={
                  (action === "notes" && !instance.releaseNotesUrl) ||
                  (action === "launch" && instance.missing)
                }
                onClick={(event) => {
                  event.stopPropagation();
                  onAction(action, instance);
                }}
                className={`flex items-center gap-[0.625rem] rounded-[0.375rem] px-[0.625rem] py-[0.5rem] text-left text-[0.8125rem] disabled:opacity-40 ${action === "uninstall" ? "text-[var(--wb-danger)] hover:bg-[var(--wb-bg-surface-active)]" : "text-[var(--wb-text-primary)] hover:bg-[var(--wb-bg-surface-active)]"}`}
              >
                <MenuActionIcon action={action} />
                {label}
              </button>
            ))}
          </div>
        )}
      </>
    );
  },
);
