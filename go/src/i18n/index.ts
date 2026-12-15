import { useCallback, type ReactNode } from 'react';

import { useApp } from '@/store/app';
import { CATALOGUE, CATALOGUE_PATTERNS } from './catalogue';
import { PATTERNS, TABLE } from './table';

export type Lang = 'en' | 'uz' | 'ru' | 'qq';
export const LANGS: { code: Lang; name: string }[] = [
  { code: 'uz', name: 'O‘zbekcha' },
  { code: 'ru', name: 'Русский' },
  { code: 'en', name: 'English' },
];

const uz = new Map<string, string>();
const ru = new Map<string, string>();
for (const line of TABLE.split('\n')) {
  const p = line.split(' ¦ ');
  if (p.length === 3) {
    uz.set(p[0].trim(), p[1].trim());
    ru.set(p[0].trim(), p[2].trim());
  }
}
// the texts the server sends in Uzbek (menus, deals, cuisines, refusals): English and Russian for each
const catEn = new Map<string, string>();
const catRu = new Map<string, string>();
for (const line of CATALOGUE.split('\n')) {
  const p = line.split(' ¦ ');
  if (p.length === 3) {
    catEn.set(p[0].trim(), p[1].trim());
    catRu.set(p[0].trim(), p[2].trim());
  }
}

/** A text from the server in English or Russian: as it is, or its pieces ("35 sm · Qo‘shimcha mozzarella", "Margherita ×2"). */
function fromServer(lang: 'en' | 'ru', s: string): string | undefined {
  const map = lang === 'ru' ? catRu : catEn;
  const hit = map.get(s);
  if (hit) return hit;
  for (const [re, e, r] of CATALOGUE_PATTERNS) {
    const m = s.match(re);
    if (m) return (lang === 'ru' ? r : e).replace(/\$(\d)/g, (_, i) => m[Number(i)] ?? '');
  }
  const times = s.match(/^(.*\S)\s*(×\s*\d+)$/);
  if (times) {
    const inner = fromServer(lang, times[1]);
    return inner ? inner + ' ' + times[2] : undefined;
  }
  for (const sep of [' · ', ', ']) {
    if (!s.includes(sep)) continue;
    const parts = s.split(sep);
    let any = false;
    const out = parts.map((x) => {
      const t = fromServer(lang, x);
      if (t) any = true;
      return t ?? x;
    });
    if (any) return out.join(sep);
  }
  return undefined;
}
const missed = new Set<string>();

/** A text of the screens in the chosen language; a text that is not in the table stays as it is (English). */
export function translate(lang: Lang, s: string): string {
  if (!s) return s;
  if (lang === 'en') return fromServer('en', s) ?? s;
  const map = lang === 'ru' ? ru : uz;
  const hit = map.get(s);
  if (hit) return hit;
  if (lang === 'ru') {
    const srv = fromServer('ru', s);
    if (srv) return srv;
  }
  for (const [re, u, r] of PATTERNS) {
    const m = s.match(re);
    if (m) return (lang === 'ru' ? r : u).replace(/\$(\d)/g, (_, i) => m[Number(i)] ?? '');
  }
  // a line made of pieces ("10-20 min · Free delivery"): each piece on its own
  if (s.includes(' · ')) {
    let any = false;
    const out = s.split(' · ').map((x) => {
      const t = translate(lang, x);
      if (t !== x) any = true;
      return t;
    });
    if (any) return out.join(' · ');
  }
  if (__DEV__ && /[A-Za-z]{3}/.test(s) && !missed.has(s)) {
    missed.add(s);
    // a text still in English: add it to i18n/table.ts
    console.log('[i18n-miss]', s);
  }
  return s;
}

/** The children of a T: a text, or the pieces of a text put together with {...}; anything else is left alone. */
export function translateChildren(children: ReactNode, lang: Lang): ReactNode {
  if (typeof children === 'string') return translate(lang, children);
  if (Array.isArray(children) && children.length && children.every((c) => typeof c === 'string' || typeof c === 'number')) return translate(lang, children.join(''));
  return children;
}

/** `const tx = useTx(); placeholder={tx('Where to?')}` for the texts that are props, not children. */
export function useTx() {
  const lang = useApp((s) => s.lang);
  return useCallback((s: string) => translate(lang, s), [lang]);
}

/** A prop's text (a placeholder) in the chosen language, outside a hook: read when the screen draws. */
export const tr = (s: string) => translate(useApp.getState().lang, s);
