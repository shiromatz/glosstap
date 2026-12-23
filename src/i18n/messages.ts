import { uiLocale, type Locale } from './languages.ts';
import dictja from './locales/ja.json' with { type: 'json' };
import dicten from './locales/en.json' with { type: 'json' };
import dictes from './locales/es.json' with { type: 'json' };
import dictko from './locales/ko.json' with { type: 'json' };
import dictzh_Hans from './locales/zh-Hans.json' with { type: 'json' };
import dictzh_Hant from './locales/zh-Hant.json' with { type: 'json' };
import dictde from './locales/de.json' with { type: 'json' };
import dictfr from './locales/fr.json' with { type: 'json' };
import dictit from './locales/it.json' with { type: 'json' };
import dictpt_BR from './locales/pt-BR.json' with { type: 'json' };
import dictpt_PT from './locales/pt-PT.json' with { type: 'json' };
import dictar from './locales/ar.json' with { type: 'json' };
import dictbn from './locales/bn.json' with { type: 'json' };
import dictbg from './locales/bg.json' with { type: 'json' };
import dictca from './locales/ca.json' with { type: 'json' };
import dictcs from './locales/cs.json' with { type: 'json' };
import dictda from './locales/da.json' with { type: 'json' };
import dictel from './locales/el.json' with { type: 'json' };
import dictfa from './locales/fa.json' with { type: 'json' };
import dictfi from './locales/fi.json' with { type: 'json' };
import dicthe from './locales/he.json' with { type: 'json' };
import dicthi from './locales/hi.json' with { type: 'json' };
import dicthr from './locales/hr.json' with { type: 'json' };
import dicthu from './locales/hu.json' with { type: 'json' };
import dictid from './locales/id.json' with { type: 'json' };
import dictlt from './locales/lt.json' with { type: 'json' };
import dictms from './locales/ms.json' with { type: 'json' };
import dictnl from './locales/nl.json' with { type: 'json' };
import dictno from './locales/no.json' with { type: 'json' };
import dictpl from './locales/pl.json' with { type: 'json' };
import dictro from './locales/ro.json' with { type: 'json' };
import dictru from './locales/ru.json' with { type: 'json' };
import dictsk from './locales/sk.json' with { type: 'json' };
import dictsv from './locales/sv.json' with { type: 'json' };
import dictta from './locales/ta.json' with { type: 'json' };
import dictth from './locales/th.json' with { type: 'json' };
import dicttr from './locales/tr.json' with { type: 'json' };
import dictuk from './locales/uk.json' with { type: 'json' };
import dictur from './locales/ur.json' with { type: 'json' };
import dictvi from './locales/vi.json' with { type: 'json' };

export type Messages = typeof dicten;

export const catalogs: Record<Locale, Messages> = {
  'ja': dictja,
  'en': dicten,
  'es': dictes,
  'ko': dictko,
  'zh-Hans': dictzh_Hans,
  'zh-Hant': dictzh_Hant,
  'de': dictde,
  'fr': dictfr,
  'it': dictit,
  'pt-BR': dictpt_BR,
  'pt-PT': dictpt_PT,
  'ar': dictar,
  'bn': dictbn,
  'bg': dictbg,
  'ca': dictca,
  'cs': dictcs,
  'da': dictda,
  'el': dictel,
  'fa': dictfa,
  'fi': dictfi,
  'he': dicthe,
  'hi': dicthi,
  'hr': dicthr,
  'hu': dicthu,
  'id': dictid,
  'lt': dictlt,
  'ms': dictms,
  'nl': dictnl,
  'no': dictno,
  'pl': dictpl,
  'ro': dictro,
  'ru': dictru,
  'sk': dictsk,
  'sv': dictsv,
  'ta': dictta,
  'th': dictth,
  'tr': dicttr,
  'uk': dictuk,
  'ur': dictur,
  'vi': dictvi,
};

export function messages(ui: string): Messages {
  return catalogs[uiLocale(ui)];
}
