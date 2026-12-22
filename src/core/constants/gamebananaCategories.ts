import codenameIcon from "assets/icons/categories/codename.webp";
import exeIcon from "assets/icons/categories/exe.webp";
import fpsPlusIcon from "assets/icons/categories/fpsplus.webp";
import pSliceIcon from "assets/icons/categories/pslice.webp";
import psychOnlineIcon from "assets/icons/categories/psychonline.webp";
import vSliceIcon from "assets/icons/categories/vslice.webp";

export interface GameBananaCategorySpec {
  id: number;
  title: string;
  icon: string;
}

export const GAMEBANANA_BROWSE_CATEGORIES: readonly GameBananaCategorySpec[] = [
  { id: 3827, title: "Executables", icon: exeIcon },
  { id: 29202, title: "Base Game", icon: vSliceIcon },
  { id: 34764, title: "Codename", icon: codenameIcon },
  { id: 43798, title: "P-Slice Engine", icon: pSliceIcon },
  { id: 43850, title: "FPS Plus Engine", icon: fpsPlusIcon },
  { id: 28367, title: "Psych Online", icon: psychOnlineIcon },
];
