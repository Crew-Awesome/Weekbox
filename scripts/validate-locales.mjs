import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve('src/core/i18n/locales');
const english = readLocale('en');
const englishEntries = flatten(english);
const englishKeys = new Set(englishEntries.keys());
const locales = fs.readdirSync(root).filter((name) => fs.statSync(path.join(root, name)).isDirectory());
let failures = 0;
for (const locale of locales) {
  const translated = flatten(readLocale(locale));
  const missing = [...englishKeys].filter((key) => !translated.has(key));
  const stale = [...translated.keys()].filter((key) => !englishKeys.has(key));
  const placeholders = [...englishKeys].filter((key) => translated.has(key) && !samePlaceholders(englishEntries.get(key), translated.get(key)));
  const plurals = missingPluralCategories(locale, translated);
  const corrupt = [...translated].filter(([, value]) => isEncodingCorrupt(value)).map(([key]) => key);
  if (missing.length || placeholders.length || plurals.length || corrupt.length) failures++;
  console.log(`${locale}: ${englishKeys.size - missing.length}/${englishKeys.size} keys; ${missing.length} missing; ${placeholders.length} placeholder mismatches; ${plurals.length} missing plural forms; ${corrupt.length} encoding issues${stale.length ? `; ${stale.length} locale-only keys preserved` : ''}`);
  if (missing.length) console.log(`  Missing: ${missing.join(', ')}`);
  if (placeholders.length) console.log(`  Placeholder mismatch: ${placeholders.join(', ')}`);
  if (plurals.length) console.log(`  Plural forms: ${plurals.join(', ')}`);
  if (corrupt.length) console.log(`  Encoding: ${corrupt.join(', ')}`);
}
if (failures) process.exitCode = 1;

function readLocale(locale) {
  const bytes = fs.readFileSync(path.join(root, locale, 'translation.json'));
  const source = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  return JSON.parse(source);
}
function isEncodingCorrupt(value) {
  return /\uFFFD|[ÃÂ][\u0080-\u00FF]|â(?:€™|€|€œ|€|¦|€“|€¦|—|”|“)|ï¿½|ðŸ|\?{3,}/u.test(value);
}
function flatten(value, prefix = '', output = new Map()) {
  for (const [key, child] of Object.entries(value)) {
    const full = prefix ? `${prefix}.${key}` : key;
    if (child && typeof child === 'object' && !Array.isArray(child)) flatten(child, full, output);
    else if (typeof child === 'string') output.set(full, child);
  }
  return output;
}
function samePlaceholders(a, b) {
  const collect = (value) => [...(value.matchAll(/{{\s*-?\s*([^},\s]+)/g))].map((match) => match[1]).sort().join('|');
  return collect(a) === collect(b);
}
function missingPluralCategories(locale, entries) {
  const language = locale === 'pt-BR' ? 'pt-BR' : locale;
  const categories = new Intl.PluralRules(language).resolvedOptions().pluralCategories.filter((name) => name !== 'zero');
  const groups = new Map();
  for (const key of englishKeys) {
    const match = key.match(/^(.*)_one$/);
    if (match) groups.set(match[1], true);
  }
  const missing = [];
  for (const base of groups.keys()) {
    for (const category of categories) {
      const key = `${base}_${category}`;
      if (!entries.has(key)) missing.push(key);
    }
  }
  return missing;
}
