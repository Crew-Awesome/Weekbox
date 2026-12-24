import { useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { createPortal } from "react-dom";
import type { CarouselCardItem } from "core/types/carousel";
import { EngineInstancePicker } from "components/molecules/EngineInstancePicker";
import { useTranslation } from "react-i18next";

interface ManageModDialogProps {
  item: CarouselCardItem;
  isExecutable: boolean;
  gameBananaLinked: boolean;
  canLinkGameBanana: boolean;
  engines: {
    id: string;
    name: string;
    version: string;
    familyId: string;
    familyName: string;
    iconUrl: string;
  }[];
  missingEngineNames?: string[];
  onInstallCompatibleEngine?: () => void;
  onLinkGameBanana: () => void;
  onClose: () => void;
  onSave: (item: CarouselCardItem) => void;
}

const ENGINE_FAMILY_NAMES: Record<string, string> = {
  vslice: "Friday Night Funkin' Base Game",
  psych: "Psych Engine",
  codename: "Codename Engine",
  psychonline: "Psych Online",
  pslice: "P-Slice",
  fpsplus: "FPS Plus",
  custom: "Custom Engine",
};

export function ManageModDialog({
  item,
  isExecutable,
  gameBananaLinked,
  canLinkGameBanana,
  engines,
  missingEngineNames = [],
  onInstallCompatibleEngine,
  onLinkGameBanana,
  onClose,
  onSave,
}: ManageModDialogProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState({
    ...item,
    engineInstanceIds:
      item.engineInstanceIds ??
      (item.engineInstanceId ? [item.engineInstanceId] : []),
  });
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleThumbnailChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setDraft((current) => ({ ...current, image: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSave(draft);
  };

  const fieldClass =
    "mt-[0.375rem] h-[2.5rem] w-full rounded-[0.375rem] border-0 bg-[var(--wb-bg-control)] px-[0.75rem] text-[0.875rem] text-[var(--wb-text-topbar)] outline-none transition-colors focus:bg-[var(--wb-bg-control-hover)] focus:outline-none focus:ring-0";
  const compatibleEngines = engines.filter(
    (engine) =>
      !draft.engineFamilyId || engine.familyId === draft.engineFamilyId,
  );
  const requiredEngineName =
    compatibleEngines[0]?.familyName ??
    ENGINE_FAMILY_NAMES[draft.engineFamilyId ?? ""] ??
    draft.engineFamilyName ??
    draft.engineFamilyId;

  return createPortal(
    <div
      className="fixed inset-0 z-[999] grid place-items-center bg-black/65 p-[1rem]"
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={t("nav.manageMod")}
        className="flex max-h-[88vh] w-full max-w-[38rem] flex-col overflow-hidden rounded-[0.75rem] bg-[var(--wb-bg-surface)] text-[var(--wb-text-topbar)] shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <form className="flex min-h-0 flex-1 flex-col" onSubmit={handleSubmit}>
          <div className="wb-mobile-hide-y-scrollbar min-h-0 flex-1 overflow-y-auto">
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleThumbnailChange}
              />
              <button
                type="button"
                aria-label={t("nav.changeThumbnail")}
                className="group relative block aspect-video w-full overflow-hidden rounded-none border-0 bg-[var(--wb-bg-control)]"
                onClick={() => fileInputRef.current?.click()}
              >
                <img
                  src={draft.image}
                  alt=""
                  className="block h-full w-full object-cover"
                />
                <span className="absolute inset-0 grid place-items-center bg-black/0 text-[0.875rem] text-white opacity-0 transition-all duration-200 group-hover:bg-black/55 group-hover:opacity-100">
                  {t("manage.changeThumbnail")}
                </span>
              </button>
            </div>

            <div className="px-[1.25rem]">
            <label className="block py-[1rem]">
              <span className="block text-[0.9375rem]">
                {t("manage.modName")}
              </span>
              <input
                className={fieldClass}
                value={draft.title}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    title: event.target.value,
                  }))
                }
                maxLength={80}
                required
              />
            </label>

            {!isExecutable && (
              <div className="block py-[1rem]">
                <span className="block text-[0.9375rem]">
                  {t("nav.engineInstances")}
                </span>
                {draft.engineFamilyId && (
                <p className="mt-[0.25rem] text-[0.75rem] text-[var(--wb-text-muted)]">
                  {t("manage.requiresEngine", { name: requiredEngineName })}
                </p>
                )}
                {!!missingEngineNames.length && (
                <div className="mt-[0.375rem] rounded-[0.375rem] bg-[var(--wb-bg-surface-active)] px-[0.625rem] py-[0.5rem] text-[0.75rem] text-[var(--wb-text-muted)]">
                  <p>
                    {t("manage.missingEngines", {
                      count: missingEngineNames.length,
                      names: missingEngineNames.join(", "),
                    })}
                  </p>
                  {onInstallCompatibleEngine && (
                    <button
                      type="button"
                      onClick={onInstallCompatibleEngine}
                      className="mt-[0.25rem] text-[var(--wb-accent)]"
                    >
                      {t("engines.installCompatible")}
                    </button>
                  )}
                </div>
                )}
                <EngineInstancePicker
                  instances={engines}
                  selectedIds={draft.engineInstanceIds}
                  compatibleFamilyId={draft.engineFamilyId}
                  onAddEngine={onInstallCompatibleEngine}
                  onChange={(ids) =>
                    setDraft((current) => {
                      const primary =
                        engines.find(
                          (engine) =>
                            ids.includes(engine.id) &&
                            (!current.engineFamilyId ||
                              engine.familyId === current.engineFamilyId),
                        ) ?? engines.find((engine) => ids.includes(engine.id));
                      return {
                        ...current,
                        engineInstanceIds: ids,
                        engineInstanceId: primary?.id,
                        engine: primary?.name,
                        engineVersion: primary?.version,
                      };
                    })
                  }
                />
                </div>
            )}
            </div>
          </div>

          <footer className="flex flex-none items-center justify-end gap-[0.5rem] px-[1.25rem] py-[0.875rem]">
            {canLinkGameBanana && !gameBananaLinked && (
              <button
                type="button"
                className="mr-auto rounded-[0.375rem] bg-transparent px-[0.5rem] py-[0.5625rem] text-[0.8125rem] text-[var(--wb-text-muted)] transition-colors hover:text-[var(--wb-accent)]"
                onClick={onLinkGameBanana}
              >
                {t("manage.linkGameBanana")}
              </button>
            )}
            <button
              type="button"
              className="rounded-[0.375rem] border-0 bg-[var(--wb-bg-control)] px-[0.875rem] py-[0.5625rem] text-[0.8125rem] text-[var(--wb-text-dropdown)] transition-colors hover:bg-[var(--wb-bg-control-hover)]"
              onClick={onClose}
            >
              {t("common.cancel")}
            </button>
            <button
              type="submit"
              className="rounded-[0.375rem] border-0 bg-[var(--wb-accent)] px-[0.875rem] py-[0.5625rem] text-[0.8125rem] text-[var(--wb-bg-app)] transition-opacity hover:opacity-85"
            >
              {t("common.saveChanges")}
            </button>
          </footer>
        </form>
      </section>
    </div>,
    document.body,
  );
}
