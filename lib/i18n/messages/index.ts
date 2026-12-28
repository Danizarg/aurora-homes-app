import { appEn } from "./app-en.ts";
import { APP_LISTING } from "./app-listing.ts";
import { en } from "./en.ts";
import es from "./locales/es.ts";
import ca from "./locales/ca.ts";
import de from "./locales/de.ts";
import fr from "./locales/fr.ts";
import it from "./locales/it.ts";
import pt from "./locales/pt.ts";
import nl from "./locales/nl.ts";
import pl from "./locales/pl.ts";
import sv from "./locales/sv.ts";
import da from "./locales/da.ts";
import nb from "./locales/nb.ts";
import fi from "./locales/fi.ts";
import cs from "./locales/cs.ts";
import ro from "./locales/ro.ts";
import el from "./locales/el.ts";
import ru from "./locales/ru.ts";
import uk from "./locales/uk.ts";
import tr from "./locales/tr.ts";
import ar from "./locales/ar.ts";
import fa from "./locales/fa.ts";
import hi from "./locales/hi.ts";
import zh from "./locales/zh.ts";
import ja from "./locales/ja.ts";
import ko from "./locales/ko.ts";

/**
 * Every language's messages. English is the source: en.ts holds the texts shared with the website,
 * app-listing and app-en the app's own, which win where both have a key. Each other language is one
 * complete file in locales/. Machine-translated: have native speakers review them before launch.
 */
export const MESSAGES: Record<string, Record<string, string>> = {
  en: { ...en, ...appEn, ...APP_LISTING },
  es, ca, de, fr, it, pt, nl, pl, sv, da, nb, fi, cs, ro, el, ru, uk, tr, ar, fa, hi, zh, ja, ko,
};
