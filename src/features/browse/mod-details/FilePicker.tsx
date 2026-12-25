import { useState } from "react";
import { useTranslation } from "react-i18next";
import gamebananaServiceIcon from "assets/icons/services/gamebanana.webp";
import { enqueueDownload } from "core/native/downloads/downloadService";
import type {
  GameBananaAlternateFileSource,
  GameBananaModFile,
} from "core/native/gamebanana/modProfile";
import {
  AlternateFileSourceRow,
  FilePickerFileRow,
  type FileSelection,
} from "features/browse/mod-details/FilePickerRow";
import {
  canCheckExternalDownload,
  useFileMetadata,
} from "features/browse/mod-details/useFileMetadata";
import { openExternalLink } from "features/browse/mod-details/modDetailsUtils";

export { ServiceIcon } from "features/browse/mod-details/FilePickerRow";

export interface ModDownloadMetadata {
  version?: string;
  source?: string;
  gamebananaId?: string;
  gamebananaType?: string;
  sourceUrl?: string;
  engineFamilyId?: string;
  engineFamilyName?: string;
  gamebananaCategoryId?: number;
  creator?: string;
  creatorAvatar?: string;
}

interface FilePickerProps {
  files: GameBananaModFile[];
  sources: GameBananaAlternateFileSource[];
  modName: string;
  artwork?: string;
  onClose: () => void;
  title?: string;
  actionLabel?: string;
  providerIcon?: string;
  onSelectFile?: (file: GameBananaModFile) => Promise<void>;
  modMetadata?: ModDownloadMetadata;
}

export function FilePicker({
  files,
  sources,
  modName,
  artwork,
  onClose,
  title = "Choose a file",
  actionLabel = "Download selected file",
  providerIcon = gamebananaServiceIcon,
  onSelectFile,
  modMetadata,
}: FilePickerProps) {
  const { t } = useTranslation();
  const [queueing, setQueueing] = useState(false);
  const [queueError, setQueueError] = useState<string | null>(null);
  const sourceMetadata = useFileMetadata(sources);
  const [selection, setSelection] = useState<FileSelection | null>(() =>
    files[0]
      ? { type: "file", id: files[0].id }
      : sources[0]
        ? { type: "source", url: sources[0].url }
        : null,
  );

  const selectedFile =
    selection?.type === "file"
      ? files.find((file) => file.id === selection.id)
      : undefined;
  const selectedSource =
    selection?.type === "source"
      ? sources.find((source) => source.url === selection.url)
      : undefined;

  return (
    <div
      className="fixed inset-0 z-[300] grid place-items-center bg-black/65 p-[1rem]"
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="get-mod-title"
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[min(85vh,40rem)] w-full max-w-[35rem] flex-col overflow-hidden rounded-[0.75rem] bg-[var(--wb-bg-surface)] text-[var(--wb-text-topbar)] shadow-2xl"
      >
        <header className="flex items-center justify-between gap-[1rem] px-[1.25rem] pb-[0.75rem] pt-[1rem]">
          <h2
            id="get-mod-title"
            className="text-[1.125rem] uppercase tracking-[0.04em]"
          >
            {title}
          </h2>
          <button
            type="button"
            aria-label={t("common.close")}
            onClick={onClose}
            className="grid h-[2rem] w-[2rem] place-items-center rounded-[0.375rem] border-0 bg-transparent text-[var(--wb-text-muted)] hover:text-[var(--wb-text-topbar)]"
          >
            ×
          </button>
        </header>

        <div className="wb-mobile-hide-y-scrollbar min-h-0 flex-1 space-y-[0.25rem] overflow-y-auto px-[1rem] pb-[1rem]">
          {files.map((file) => (
            <FilePickerFileRow
              key={file.id}
              file={file}
              providerIcon={providerIcon}
              selected={selection?.type === "file" && selection.id === file.id}
              onSelect={() => setSelection({ type: "file", id: file.id })}
            />
          ))}

          {sources.map((source) => (
            <AlternateFileSourceRow
              key={source.url}
              source={source}
              selected={
                selection?.type === "source" && selection.url === source.url
              }
              onSelect={() => setSelection({ type: "source", url: source.url })}
              metadata={sourceMetadata[source.url]}
            />
          ))}

          {!files.length && !sources.length && (
            <p className="px-[0.625rem] py-[0.5rem] text-[0.875rem] text-[var(--wb-text-muted)]">
              {t("browse.ui.noFiles")}
            </p>
          )}
        </div>

        {(selectedFile || selectedSource) && (
          <footer className="flex justify-end px-[1.25rem] pb-[1rem] pt-[0.5rem]">
            {queueError && (
              <p
                role="alert"
                className="mr-auto self-center text-[0.75rem] text-[var(--wb-danger)]"
              >
                {queueError}
              </p>
            )}
            {selectedFile ? (
              <button
                type="button"
                disabled={queueing}
                onClick={() => {
                  setQueueing(true);
                  setQueueError(null);
                  const operation = onSelectFile
                    ? onSelectFile(selectedFile)
                    : enqueueDownload({
                        kind: "mod",
                        name: modName,
                        url: selectedFile.downloadUrl,
                        artwork,
                        fileName: selectedFile.name,
                        expectedSize: selectedFile.size,
                        mod: modMetadata,
                      }).then(() => undefined);
                  void operation.then(onClose).catch((reason: unknown) => {
                    setQueueing(false);
                    setQueueError(
                      reason instanceof Error ? reason.message : String(reason),
                    );
                  });
                }}
                className="rounded-[0.375rem] bg-[var(--wb-accent)] px-[1rem] py-[0.625rem] text-[0.875rem] text-[var(--wb-bg-app)] transition-opacity hover:opacity-85 disabled:cursor-wait disabled:opacity-60"
              >
                {queueing ? "Adding to Downloads…" : actionLabel}
              </button>
            ) : selectedSource ? (
              <div className="flex items-center gap-[0.5rem]">
                {sourceMetadata[selectedSource.url]?.downloadable ? (
                  <button
                    type="button"
                    disabled={queueing}
                    onClick={() => {
                      setQueueing(true);
                      setQueueError(null);
                      void enqueueDownload({
                        kind: "mod",
                        name: modName,
                        url: selectedSource.url,
                        artwork,
                        fileName: sourceMetadata[selectedSource.url]?.filename,
                        expectedSize: sourceMetadata[selectedSource.url]?.size,
                        mod: modMetadata,
                      })
                        .then(onClose)
                        .catch((reason: unknown) => {
                          setQueueing(false);
                          setQueueError(
                            reason instanceof Error
                              ? reason.message
                              : String(reason),
                          );
                        });
                    }}
                    className="rounded-[0.375rem] bg-[var(--wb-accent)] px-[1rem] py-[0.625rem] text-[0.875rem] text-[var(--wb-bg-app)] transition-opacity hover:opacity-85 disabled:cursor-wait disabled:opacity-60"
                  >
                    {queueing ? "Adding to Downloads…" : actionLabel}
                  </button>
                ) : sourceMetadata[selectedSource.url] === undefined &&
                  canCheckExternalDownload(selectedSource.url) ? (
                  <button
                    type="button"
                    disabled
                    className="rounded-[0.375rem] bg-[var(--wb-accent)] px-[1rem] py-[0.625rem] text-[0.875rem] text-[var(--wb-bg-app)] opacity-60"
                  >
                    {t("browse.ui.checkingSource")}
                  </button>
                ) : null}
                <a
                  href={selectedSource.url}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(event) =>
                    openExternalLink(event, selectedSource.url)
                  }
                  className="rounded-[0.375rem] bg-[var(--wb-bg-control)] px-[1rem] py-[0.625rem] text-[0.875rem] text-[var(--wb-text-topbar)] no-underline transition-colors hover:bg-[var(--wb-bg-control-hover)]"
                >
                  {t("browse.ui.openSource")}
                </a>
              </div>
            ) : null}
          </footer>
        )}
      </section>
    </div>
  );
}
