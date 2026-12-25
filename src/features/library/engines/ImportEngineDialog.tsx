import { useState } from "react";
import { useTranslation } from "react-i18next";
import { open } from "@tauri-apps/plugin-dialog";
import { enqueueDownload } from "core/native/downloads/downloadService";
import {
  importEngineFolder,
  inspectEngineFolder,
  type EngineFamily,
} from "core/native/engines/engineService";
import {
  EngineFamilyPicker,
  ThemedChoice,
  buttonClass,
} from "features/library/engines/engineUi";

interface ImportEngineDialogProps {
  families: EngineFamily[];
  onClose: () => void;
  onImported: () => void;
}

export function ImportEngineDialog({
  families,
  onClose,
  onImported,
}: ImportEngineDialogProps) {
  const { t } = useTranslation();
  const [path, setPath] = useState("");
  const [inspection, setInspection] = useState<{
    path: string;
    executables: string[];
    modDirectories: string[];
    familyId?: string;
    version?: string;
  } | null>(null);
  const [family, setFamily] = useState(
    families.find((item) => item.id === "custom") ?? families[0],
  );
  const [name, setName] = useState("");
  const [version, setVersion] = useState("Local");
  const [executable, setExecutable] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [archive, setArchive] = useState(false);

  const selectFolder = async () => {
    const selected = await open({
      directory: true,
      multiple: false,
      title: "Choose an engine folder",
    });
    if (!selected || Array.isArray(selected)) return;
    setPath(selected);
    setArchive(false);
    setError(null);
    try {
      const result = await inspectEngineFolder(selected);
      setInspection(result);
      setName(result.path);
      setExecutable(
        result.executables.length === 1 ? result.executables[0] : "",
      );
      if (result.familyId)
        setFamily(
          families.find((item) => item.id === result.familyId) ?? family,
        );
      if (result.version) setVersion(result.version);
    } catch (reason) {
      setInspection(null);
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const selectArchive = async () => {
    const selected = await open({
      multiple: false,
      title: "Choose an engine archive",
      filters: [
        {
          name: "Engine archives",
          extensions: ["zip", "7z", "rar", "tar", "gz"],
        },
      ],
    });
    if (!selected || Array.isArray(selected)) return;
    const fileName = selected.split(/[\\/]/).pop() ?? "Imported Engine";
    const baseName = fileName.replace(/\.(?:tar\.gz|tgz|zip|7z|rar|gz)$/i, "");
    const normalizedName = baseName
      .normalize("NFKD")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim()
      .toLocaleLowerCase();
    const detectedFamily = families.find((item) => {
      if (item.id === "custom") return false;
      const familyName = item.name
        .normalize("NFKD")
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim()
        .toLocaleLowerCase();
      return (
        normalizedName.includes(item.id.toLocaleLowerCase()) ||
        (familyName.length > 4 && normalizedName.includes(familyName))
      );
    });
    const detectedVersion = baseName.match(
      /(?:^|[^\d])v?(\d+\.\d+(?:\.\d+)?)(?:$|[^\d])/i,
    )?.[1];
    setPath(selected);
    setArchive(true);
    setInspection(null);
    setName(baseName);
    setExecutable("");
    setVersion(detectedVersion ?? "Local");
    if (detectedFamily) setFamily(detectedFamily);
    setError(null);
  };

  const submit = async () => {
    if (!path || (!archive && !executable)) return;
    setWorking(true);
    setError(null);
    try {
      if (archive) {
        await enqueueDownload({
          kind: "engine",
          name: name.trim(),
          url: "",
          localPath: path,
          fileName: path.split(/[\\/]/).pop(),
          engine: {
            familyId: family.id,
            familyName: family.name,
            instanceName: name.trim(),
            version: version.trim() || "Local",
            icon: family.icon,
          },
        });
      } else {
        await importEngineFolder({
          sourcePath: path,
          familyId: family.id,
          familyName: family.name,
          name: name.trim(),
          version: version.trim() || "Local",
          executable,
          icon: family.icon,
          copyIntoLibrary: true,
          modDirectories: inspection?.modDirectories ?? [],
        });
      }
      onImported();
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setWorking(false);
    }
  };

  return (
    <div
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-[1rem]"
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-engine-title"
        className="flex max-h-[85vh] w-full max-w-[30rem] flex-col gap-[0.625rem] overflow-y-auto rounded-[0.75rem] bg-[var(--wb-bg-app)] p-[1rem] text-[var(--wb-text-primary)]"
      >
        <header className="flex items-center justify-between">
          <h2
            id="import-engine-title"
            className="font-[var(--wb-font-primary)] text-[1.125rem] uppercase"
          >
            {t("engines.importTitle")}
          </h2>
        </header>
        <div className="grid grid-cols-2 gap-[0.625rem]">
          <button
            type="button"
            onClick={() => void selectFolder()}
            className="flex min-h-[5.5rem] flex-col items-center justify-center gap-[0.5rem] rounded-[0.5rem] bg-[var(--wb-bg-surface)] p-[0.75rem] text-[0.8125rem] text-[var(--wb-text-primary)] transition-colors hover:bg-[var(--wb-bg-surface-hover)] hover:text-[var(--wb-accent)]"
          >
            {t("engines.chooseEngineFolder")}
          </button>
          <button
            type="button"
            onClick={() => void selectArchive()}
            className="flex min-h-[5.5rem] flex-col items-center justify-center gap-[0.5rem] rounded-[0.5rem] bg-[var(--wb-bg-surface)] p-[0.75rem] text-[0.8125rem] text-[var(--wb-text-primary)] transition-colors hover:bg-[var(--wb-bg-surface-hover)] hover:text-[var(--wb-accent)]"
          >
            {t("engines.chooseEngineArchive")}
          </button>
        </div>
        {path && (
          <>
            <p className="truncate text-[0.6875rem] text-[var(--wb-text-muted)]">
              {path}
            </p>
            <EngineFamilyPicker
              families={families}
              value={family}
              onChange={setFamily}
            />
            <label className="flex flex-col gap-[0.25rem] text-[0.75rem] text-[var(--wb-text-muted)]">
              {t("engines.instanceName")}
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                className="rounded-[0.375rem] bg-[var(--wb-bg-surface)] px-[0.625rem] py-[0.5rem] text-[0.8125rem] text-[var(--wb-text-primary)]"
              />
            </label>
            <label className="flex flex-col gap-[0.25rem] text-[0.75rem] text-[var(--wb-text-muted)]">
              {t("engines.versionName")}
              <input
                value={version}
                onChange={(event) => setVersion(event.target.value)}
                className="rounded-[0.375rem] bg-[var(--wb-bg-surface)] px-[0.625rem] py-[0.5rem] text-[0.8125rem] text-[var(--wb-text-primary)]"
              />
            </label>
            {inspection && inspection.executables.length > 1 && (
              <ThemedChoice
                label="Executable"
                value={executable}
                options={inspection.executables.map((item) => ({
                  value: item,
                  label: item,
                }))}
                onChange={setExecutable}
              />
            )}
            {inspection && inspection.executables.length === 1 && (
              <p className="text-[0.75rem] text-[var(--wb-text-muted)]">
                {t("engines.executableLabel")} {inspection.executables[0]}
              </p>
            )}
            {archive && (
              <p className="text-[0.75rem] text-[var(--wb-text-muted)]">
                {t("engines.detectExecutable")}
              </p>
            )}
          </>
        )}
        {error && (
          <p role="alert" className="text-[0.75rem] text-[var(--wb-danger)]">
            {error}
          </p>
        )}
        <footer className="mt-[0.25rem] flex justify-end gap-[0.5rem]">
          <button type="button" onClick={onClose} className={buttonClass(true)}>
            {t("common.cancel")}
          </button>
          <button
            type="button"
            disabled={
              !path || !name.trim() || (!archive && !executable) || working
            }
            onClick={() => void submit()}
            className={`${buttonClass()} disabled:opacity-50`}
          >
            {working ? t("engines.copying") : t("engines.importTitle")}
          </button>
        </footer>
      </section>
    </div>
  );
}
