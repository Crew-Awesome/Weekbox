import type { SupportedLanguage } from "core/i18n";
import de from "assets/icons/flags/de.svg?url";
import gb from "assets/icons/flags/gb.svg?url";
import es from "assets/icons/flags/es.svg?url";
import fr from "assets/icons/flags/fr.svg?url";
import id from "assets/icons/flags/id.svg?url";
import it from "assets/icons/flags/it.svg?url";
import pl from "assets/icons/flags/pl.svg?url";
import pt from "assets/icons/flags/pt.svg?url";
import br from "assets/icons/flags/br.svg?url";
import ru from "assets/icons/flags/ru.svg?url";
import tr from "assets/icons/flags/tr.svg?url";
import cn from "assets/icons/flags/cn.svg?url";
import tw from "assets/icons/flags/tw.svg?url";

const FLAGS: Record<SupportedLanguage, string> = {
  de,
  en: gb,
  es,
  fr,
  id,
  it,
  pl,
  pt,
  "pt-BR": br,
  ru,
  tr,
  zh: cn,
  "zh-TW": tw,
};

export function LanguageFlag({ code }: { code: SupportedLanguage }) {
  return (
    <img
      aria-hidden="true"
      alt=""
      src={FLAGS[code]}
      className="h-3 w-4 flex-none rounded-[0.125rem] object-cover shadow-[0_0_0_1px_rgb(255_255_255/15%)]"
    />
  );
}
