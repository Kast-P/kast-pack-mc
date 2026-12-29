import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADDITIONAL_LANGUAGES,
  DEFAULT_LANGUAGE,
  PRIMARY_LANGUAGES,
  SUPPORTED_LANGUAGES,
  isSupportedLanguage,
  resolveInitialLanguage,
} from './languages';
import { REQUIRED_TRANSLATION_KEYS, TRANSLATIONS, translate } from './translations';

test('primary languages are Russian, English, and Polish', () => {
  assert.deepEqual(
    PRIMARY_LANGUAGES.map((l) => l.code),
    ['ru', 'en', 'pl']
  );
  assert.ok(ADDITIONAL_LANGUAGES.length >= 6);
  assert.equal(SUPPORTED_LANGUAGES.length, PRIMARY_LANGUAGES.length + ADDITIONAL_LANGUAGES.length);
});

test('isSupportedLanguage and resolveInitialLanguage fall back to Russian', () => {
  assert.equal(isSupportedLanguage('pl'), true);
  assert.equal(isSupportedLanguage('ja'), true);
  assert.equal(isSupportedLanguage('xx'), false);
  assert.equal(resolveInitialLanguage('en'), 'en');
  assert.equal(resolveInitialLanguage('unknown'), DEFAULT_LANGUAGE);
  assert.equal(resolveInitialLanguage(null), 'ru');
});

test('ru, en, and pl cover all required translation keys', () => {
  for (const lang of ['ru', 'en', 'pl'] as const) {
    for (const key of REQUIRED_TRANSLATION_KEYS) {
      assert.ok(TRANSLATIONS[lang][key], `Missing key "${key}" in language "${lang}"`);
    }
  }
});

test('translate interpolates variables and falls back to English for minor languages', () => {
  assert.equal(translate('en', 'nav.stagedAdded', { count: 3 }), 'Staged items: +3');
  assert.equal(translate('pl', 'nav.stagedAdded', { count: 2 }), 'Dodano do zestawu: +2');
  // German doesn't override empty.feat1Title — should fall back cleanly to English
  assert.equal(translate('de', 'empty.feat1Title'), '1. Everything via ZIP archives');
  assert.equal(translate('zh', 'nav.settings'), '设置');
});
