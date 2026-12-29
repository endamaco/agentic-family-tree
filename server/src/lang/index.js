/* The words of the online part, in the language of the archive. The site's own words are in site/js/lang/. */
import { createRequire } from 'node:module';
import en from './en.js';
import it from './it.js';

const require = createRequire(import.meta.url);
const LANGS = { en, it };

export function wordsFor(archive) {
  const code = Object.hasOwn(LANGS, archive.config?.language) ? archive.config.language : 'en';
  return { ...LANGS[code], code, site: require(`../../../site/js/lang/${code}.js`) };
}
