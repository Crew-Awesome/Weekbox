import { FS } from "../../../../backend/services/filesystem/index.js";
import { modCatalogService } from "../../../../backend/services/mod-catalog.service.js";
import { dependencyReviewModal } from "./dependencyReviewModal.js";
import { downloadChoiceModal } from "./downloadChoiceModal.js";
import { downloadMod } from "./downloadMod.js";
function buildDownloadSnapshot(selectedDownload) {
  return {
    sourceType: selectedDownload.type,
    fileName: selectedDownload.fileName,
    fileSize: selectedDownload.fileSize,
    providerBuildId: selectedDownload.providerBuildId || null,
    downloadedFile: {
      id: selectedDownload.id || null,
      name: selectedDownload.name || selectedDownload.fileName || null,
      fileName: selectedDownload.fileName || null,
      fileSize: Number(selectedDownload.fileSize) || 0,
      downloadUrl: selectedDownload.downloadUrl || null,
      type: selectedDownload.type || null,
    },
  };
}

function buildAuthorAndTimingSnapshot(data) {
  return {
    author: data.author || null,
    authorId: data.authorId || null,
    authorAvatar: data.authorAvatar || data.userPfp || null,
    credits: Array.isArray(data.credits) ? data.credits : [],
    requirementLinks: Array.isArray(data.requirementLinks)
      ? data.requirementLinks
      : [],
    submittedAt: Number(data.submittedAt) || 0,
    updatedAt: Number(data.updatedAt) || 0,
    modifiedAt: Number(data.modifiedAt) || 0,
    submittedTimeAgo: data.submittedTimeAgo || data.timeAgo || "",
    updatedTimeAgo: data.updatedTimeAgo || "",
    modifiedTimeAgo: data.modifiedTimeAgo || "",
    installedAt: Date.now(),
    likes: Number(data.likes) || 0,
    views: Number(data.views) || 0,
    downloads: Number(data.downloads) || 0,
    followers: Number(data.followers) || 0,
  };
}

function buildMediaAndProviderSnapshot(data) {
  const images = Array.isArray(data.images)
    ? data.images.filter((url) => url && !url.includes("placeholder-mini"))
    : [];
  const image = data.image || images[0] || null;
  const sourceUrl = data.sourceUrl || data.gameBananaUrl || null;
  const backstageIcon = data.source === "backstage" ? data.icon || null : null;
  const providerId =
    data.sourceId ||
    String(data.id).replace(/^(?:mod|tool|peo|backstage|gamejolt):/, "");
  const source = data.source || "gamebanana";

  return {
    toastThumbnail: image,
    downloadIcon: backstageIcon,
    providerIconUrl: backstageIcon,
    source,
    image,
    images,
    sourceUrl,
    providerSource: source,
    providerId,
    providerType: data.type || null,
    providerUrl: sourceUrl,
  };
}

function getInstallMetadata(data, selectedDownload) {
  return {
    originalId: data.id ?? null,
    title: data.title || null,
    kind: data.kind || "mod",
    categoryId: data.categoryId || null,
    category: data.categoryName || data.category || null,
    rating: data.rating ?? null,
    description: data.description || "",
    shortDescription: data.subtitle || "",
    engineLocked: Boolean(data.engineLocked),
    ...buildMediaAndProviderSnapshot(data),
    ...buildDownloadSnapshot(selectedDownload),
    ...buildAuthorAndTimingSnapshot(data),
  };
}

export class ModInstallWorkflow {
  async install(data, { openMod, onInstalled, selectedOption = null }) {
    let selectedDownload =
      selectedOption ||
      (await downloadChoiceModal.choose(data.downloadOptions || []));
    if (!selectedDownload) return;
    const linkedModId = modCatalogService.resolveModIdFromUrl(
      selectedDownload.downloadUrl,
    );
    if (linkedModId) {
      await openMod(linkedModId);
      return;
    }
    const requirements = data.requirements || [];
    const selected = requirements.length
      ? await dependencyReviewModal.review(requirements)
      : [];
    if (selected === null) return;
    for (const dependency of selected) {
      const installed = await FS.isModInstalled(dependency.dependencyId);
      if (installed) continue;
      const installedDependency = await downloadMod.install(
        dependency.dependencyId,
        dependency.title,
        dependency.downloadUrl,
        data.engineId,
        {
          sourceType: dependency.downloadType || dependency.type,
          fileSize: dependency.fileSize,
          toastThumbnail: dependency.thumbnail,
        },
      );
      if (!installedDependency) return;
    }
    const installedMod = await downloadMod.install(
      data.id,
      data.title,
      selectedDownload.downloadUrl,
      data.engineId,
      getInstallMetadata(data, selectedDownload),
    );
    if (!installedMod) return;
    const installedCount = await FS.getInstalledModCount(data.id);
    onInstalled(data, installedCount);
  }
}
