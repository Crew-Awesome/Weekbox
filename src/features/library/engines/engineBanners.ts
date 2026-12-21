import codename from "assets/images/engine-banners/codename.webp";
import fpsplus from "assets/images/engine-banners/fpsplus.webp";
import pslice from "assets/images/engine-banners/pslice.webp";
import psych from "assets/images/engine-banners/psych.webp";
import psychonline from "assets/images/engine-banners/psychonline.webp";
import vslice from "assets/images/engine-banners/vslice.webp";

const engineBanners: Record<string, string> = {
  vslice,
  psych,
  codename,
  psychonline,
  pslice,
  fpsplus,
};

export const engineBanner = (familyId: string) => engineBanners[familyId];
