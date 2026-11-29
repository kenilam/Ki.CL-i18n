import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';

import { backend } from 'i18n/backend';
import { rememberedLanguage } from 'i18n/choice';
import { NAMESPACE, SOURCE } from 'i18n/constants';
import { loadTranslations } from 'i18n/translations';

i18next.on('languageChanged', (language) => {
  document.documentElement.lang = language;
  document.documentElement.dir = i18next.dir(language);
});

/**
 * Run on its own, this page sets up i18next the way any consumer would: it
 * asks which language the visitor gets and plugs in the backend.
 */
const ready = (async () => {
  let lng = SOURCE;

  try {
    const { contentLanguage } = await loadTranslations(
      rememberedLanguage() || navigator.language,
      [NAMESPACE]
    );

    lng = contentLanguage.split(',')[0]?.trim() || lng;
  } catch (error) {
    console.error(error);
  }

  return i18next
    .use(backend)
    .use(initReactI18next)
    .init({
      defaultNS: NAMESPACE,
      fallbackLng: false,
      interpolation: { escapeValue: false },
      load: 'currentOnly',
      lng,
      ns: [NAMESPACE],
    });
})();

export { ready };
