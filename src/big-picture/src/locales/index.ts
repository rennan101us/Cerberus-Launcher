import ar from "./ar/translation.json";
import be from "./be/translation.json";
import bg from "./bg/translation.json";
import ca from "./ca/translation.json";
import cs from "./cs/translation.json";
import da from "./da/translation.json";
import de from "./de/translation.json";
import el from "./el/translation.json";
import en from "./en/translation.json";
import es from "./es/translation.json";
import et from "./et/translation.json";
import fa from "./fa/translation.json";
import fi from "./fi/translation.json";
import fr from "./fr/translation.json";
import hu from "./hu/translation.json";
import id from "./id/translation.json";
import it from "./it/translation.json";
import ja from "./ja/translation.json";
import kk from "./kk/translation.json";
import ko from "./ko/translation.json";
import lv from "./lv/translation.json";
import nb from "./nb/translation.json";
import nl from "./nl/translation.json";
import pl from "./pl/translation.json";
import ptBR from "./pt-BR/translation.json";
import ptPT from "./pt-PT/translation.json";
import ro from "./ro/translation.json";
import ru from "./ru/translation.json";
import sl from "./sl/translation.json";
import sv from "./sv/translation.json";
import tr from "./tr/translation.json";
import uk from "./uk/translation.json";
import uz from "./uz/translation.json";
import vi from "./vi/translation.json";
import zh from "./zh/translation.json";

export const BIG_PICTURE_LANGUAGES = [
  "ar",
  "be",
  "bg",
  "ca",
  "cs",
  "da",
  "de",
  "el",
  "en",
  "es",
  "et",
  "fa",
  "fi",
  "fr",
  "hu",
  "id",
  "it",
  "ja",
  "kk",
  "ko",
  "lv",
  "nb",
  "nl",
  "pl",
  "pt-BR",
  "pt-PT",
  "ro",
  "ru",
  "sl",
  "sv",
  "tr",
  "uk",
  "uz",
  "vi",
  "zh",
] as const;

export type BigPictureLanguage = (typeof BIG_PICTURE_LANGUAGES)[number];

const allLocales: Record<
  BigPictureLanguage,
  { exact: Record<string, string>; format: Record<string, string> }
> = {
  ar,
  be,
  bg,
  ca,
  cs,
  da,
  de,
  el,
  en,
  es,
  et,
  fa,
  fi,
  fr,
  hu,
  id,
  it,
  ja,
  kk,
  ko,
  lv,
  nb,
  nl,
  pl,
  "pt-BR": ptBR,
  "pt-PT": ptPT,
  ro,
  ru,
  sl,
  sv,
  tr,
  uk,
  uz,
  vi,
  zh,
};

export const exactTranslations = Object.fromEntries(
  BIG_PICTURE_LANGUAGES.map((lang) => [lang, allLocales[lang].exact])
) as Record<BigPictureLanguage, Record<string, string>>;

export const formatResources = Object.fromEntries(
  BIG_PICTURE_LANGUAGES.map((lang) => [lang, allLocales[lang].format])
) as Record<BigPictureLanguage, Record<string, string>>;
