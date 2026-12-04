import { backstageApi } from "../../../../backend/providers/backstage/backstage.provider.js";

function isMissingAvatar(url) {
  return (
    !url ||
    /(?:static\/img\/defaults\/avatar\.gif|(?:assets\/)?img\/placeholder-mini\.jpg)/i.test(
      url,
    )
  );
}

function resolveProfileId(author) {
  if (author?.id) return author.id;
  const match = String(author?.url || "").match(/\/members\/(\d+)(?:\/|$)/i);
  return match?.[1] || null;
}

function createPlaceholderAvatarEl() {
  const span = document.createElement("span");
  span.className = "material-symbols-rounded filled mdm-credit-avatar-placeholder";
  span.setAttribute("aria-hidden", "true");
  span.textContent = "person";
  return span;
}

function mountAvatarInCircle(circle, avatarUrl) {
  circle.replaceChildren();
  if (isMissingAvatar(avatarUrl)) {
    circle.appendChild(createPlaceholderAvatarEl());
    return;
  }
  const img = document.createElement("img");
  img.className = "mdm-credit-pill-img";
  img.alt = "";
  img.loading = "lazy";
  img.src = avatarUrl;
  img.onerror = () => {
    img.onerror = null;
    circle.replaceChildren(createPlaceholderAvatarEl());
  };
  circle.appendChild(img);
}

function renderGameJoltTracks(groups, empty, data, safeExternalUrl) {
  const songs = Array.isArray(data.songs)
    ? data.songs.filter((song) => song?.title || song?.filename)
    : [];
  if (empty) empty.hidden = songs.length > 0;
  for (const song of songs) {
    const row = document.createElement("div");
    row.className = "gamejolt-track-row";
    const heading = document.createElement("div");
    heading.className = "gamejolt-track-heading";
    const copy = document.createElement("span");
    copy.className = "gamejolt-track-copy";
    const title = document.createElement("strong");
    title.textContent = song.title || song.filename || "Untitled track";
    copy.append(title);
    heading.append(copy);
    row.appendChild(heading);
    const url = safeExternalUrl(song.url);
    if (url) {
      const audio = document.createElement("audio");
      audio.className = "gamejolt-track-player";
      audio.controls = true;
      audio.preload = "none";
      audio.src = url;
      audio.setAttribute("aria-label", `Play ${title.textContent}`);
      audio.addEventListener("play", () => {
        document
          .querySelectorAll("#mod-modal .gamejolt-track-player")
          .forEach((other) => {
            if (other !== audio) other.pause();
          });
      });
      row.appendChild(audio);
    }
    groups.appendChild(row);
  }
}

function createContributorPill({ author, dataSource, openAuthor, safeExternalUrl, creditAvatars }) {
  const profileId = resolveProfileId(author);
  const externalUrl =
    !profileId && dataSource !== "backstage" ? safeExternalUrl(author.url) : "";
  const isClickable = Boolean(profileId || externalUrl);

  const pill = document.createElement(isClickable ? "button" : "div");
  pill.className = `mdm-credit-pill${isClickable ? " is-clickable" : ""}`;
  if (isClickable) {
    pill.type = "button";
    pill.title = profileId
      ? `Open ${author.name}'s profile`
      : author.name || "";
    pill.addEventListener("click", () => {
      if (profileId) {
        openAuthor(profileId, author.source || dataSource || "gamebanana");
      } else if (externalUrl) {
        Neutralino.os.open(externalUrl).catch(() => {});
      }
    });
  }

  const circle = document.createElement("span");
  circle.className = "mdm-credit-pill-avatar";
  circle.setAttribute("aria-hidden", "true");
  mountAvatarInCircle(circle, author.avatar);

  if (dataSource === "backstage" && author.id != null) {
    const userId = String(author.id);
    if (!creditAvatars.has(userId)) creditAvatars.set(userId, []);
    creditAvatars.get(userId).push(circle);
  }

  const copy = document.createElement("span");
  copy.className = "mdm-credit-pill-copy";

  const name = document.createElement("span");
  name.className = "mdm-credit-pill-name";
  name.textContent = author.name || "Unknown";
  copy.appendChild(name);

  if (author.role) {
    const role = document.createElement("span");
    role.className = "mdm-credit-pill-role";
    role.textContent = author.role;
    copy.appendChild(role);
  }

  pill.append(circle, copy);
  return pill;
}

export function renderModalContributors(
  data,
  { safeExternalUrl, openAuthor },
) {
  const groups = document.getElementById("modal-credit-groups");
  const empty = document.getElementById("modal-no-credits");
  if (!groups) return;
  groups.replaceChildren();

  if (data.source === "gamejolt") {
    renderGameJoltTracks(groups, empty, data, safeExternalUrl);
    return;
  }

  const credits = Array.isArray(data.credits) ? data.credits : [];
  if (empty) empty.hidden = credits.length > 0;

  const fragment = document.createDocumentFragment();
  const creditAvatars = new Map();

  for (const group of credits) {
    const section = document.createElement("section");
    section.className = "mdm-credit-group";

    const heading = document.createElement("h3");
    heading.className = "mdm-credit-group-title";
    heading.textContent = group.name || "Contributors";

    const pillsWrap = document.createElement("div");
    pillsWrap.className = "mdm-credit-pills";

    for (const author of group.authors || []) {
      pillsWrap.appendChild(
        createContributorPill({
          author,
          dataSource: data.source,
          openAuthor,
          safeExternalUrl,
          creditAvatars,
        }),
      );
    }

    section.append(heading, pillsWrap);
    fragment.appendChild(section);
  }

  groups.appendChild(fragment);

  creditAvatars.forEach((circles, userId) => {
    void backstageApi
      .getUserProfile(userId)
      .then((profile) => {
        if (!profile?.avatar) return;
        circles.forEach((circle) => {
          if (circle.isConnected) mountAvatarInCircle(circle, profile.avatar);
        });
      })
      .catch(() => {});
  });
}
