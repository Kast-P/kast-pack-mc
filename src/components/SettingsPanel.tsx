import { Check, Globe } from 'lucide-react';
import {
  ADDITIONAL_LANGUAGES,
  PRIMARY_LANGUAGES,
  getLanguageMeta,
  type LanguageCode,
  type LanguageOption,
} from '../i18n/languages';
import { useI18n } from '../i18n/I18nContext';

function LanguageCard({
  item,
  selected,
  onSelect,
  activeLabel,
  large,
}: {
  item: LanguageOption;
  selected: boolean;
  onSelect: (code: LanguageCode) => void;
  activeLabel: string;
  large?: boolean;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      data-testid={`lang-option-${item.code}`}
      onClick={() => onSelect(item.code)}
      className={`w-full rounded-xl border text-left transition-colors flex items-center justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
        large ? 'px-4 py-3.5' : 'px-3.5 py-2.5'
      } ${
        selected
          ? 'border-emerald-500/60 bg-emerald-500/10 text-slate-100'
          : 'border-slate-800 bg-[#0F141B] text-slate-300 hover:border-slate-700 hover:bg-slate-800/50'
      }`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <span
          className={`inline-flex items-center justify-center rounded-md font-mono text-xs font-semibold shrink-0 ${
            large ? 'h-9 w-9' : 'h-7 w-7'
          } ${
            selected
              ? 'bg-emerald-500 text-slate-950'
              : 'bg-slate-800 text-slate-300 border border-slate-700/80'
          }`}
        >
          {item.shortCode}
        </span>
        <div className="min-w-0">
          <div className={`font-medium truncate ${large ? 'text-sm' : 'text-xs sm:text-sm'}`}>
            {item.nativeName}
          </div>
          {item.ruName !== item.nativeName && (
            <div className="text-[11px] text-slate-500 truncate">{item.ruName}</div>
          )}
        </div>
      </div>

      {selected && (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 shrink-0 whitespace-nowrap">
          <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
          {large && <span>{activeLabel}</span>}
        </span>
      )}
    </button>
  );
}

export function SettingsPanel() {
  const { language, setLanguage, t } = useI18n();
  const currentMeta = getLanguageMeta(language);

  return (
    <div className="max-w-4xl space-y-6">
      <div className="space-y-1.5 pb-5 border-b border-slate-800/80">
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-100">
          {t('settings.title')}
        </h1>
        <p className="text-sm text-slate-400 max-w-2xl">{t('settings.subtitle')}</p>
      </div>

      <section className="rounded-xl border border-slate-800 bg-[#131920] p-5 sm:p-6 space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-base font-medium text-slate-100">
              <Globe className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
              <h2>{t('settings.languageTitle')}</h2>
            </div>
            <p className="text-xs text-slate-400">{t('settings.languageDesc')}</p>
          </div>
          <span className="hidden sm:inline-flex items-center rounded-md border border-slate-700 bg-[#0F141B] px-2.5 py-1 font-mono text-xs text-emerald-400 shrink-0">
            {currentMeta.shortCode} · {currentMeta.nativeName}
          </span>
        </div>

        <div className="space-y-3" role="radiogroup" aria-label={t('settings.languageTitle')}>
          <div className="text-xs font-medium text-slate-400">{t('settings.primaryGroup')}</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {PRIMARY_LANGUAGES.map((item) => (
              <LanguageCard
                key={item.code}
                item={item}
                selected={language === item.code}
                onSelect={setLanguage}
                activeLabel={t('settings.active')}
                large
              />
            ))}
          </div>

          <div className="pt-3 text-xs font-medium text-slate-400">
            {t('settings.additionalGroup')}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {ADDITIONAL_LANGUAGES.map((item) => (
              <LanguageCard
                key={item.code}
                item={item}
                selected={language === item.code}
                onSelect={setLanguage}
                activeLabel={t('settings.active')}
              />
            ))}
          </div>
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#0F141B] px-4 py-3 text-xs text-slate-400 space-y-1">
          <div className="font-medium text-slate-200">
            {t('settings.savedHint', { lang: currentMeta.nativeName })}
          </div>
          <p>{t('settings.noteDesc')}</p>
        </div>
      </section>
    </div>
  );
}
