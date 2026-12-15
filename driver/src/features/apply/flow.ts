import type { Href, useRouter } from 'expo-router';

import type { ApplicationView } from '@/services/taxi';

/** The application's steps, in the order a new driver goes through them. */
export const STEPS = ['person', 'car', 'kinds', 'docs'] as const;
export type Step = (typeof STEPS)[number];
type Router = ReturnType<typeof useRouter>;

/** Whether a step is filled in (the years being too few is shown on the step, it is not "unfilled"). */
export function stepDone(v: ApplicationView | null, s: Step) {
  if (!v) return false;
  if (s === 'person') return !v.missing.includes('full_name') && !v.missing.includes('license_date');
  if (s === 'car') return !v.missing.includes('car');
  if (s === 'kinds') return v.want_kinds.length > 0;
  return !v.missing.some((m) => m.startsWith('doc:'));
}

const HREF: Record<Step, Href> = {
  person: '/apply/person' as Href,
  car: '/apply/car' as Href,
  kinds: { pathname: '/work', params: { apply: '1' } } as unknown as Href,
  docs: '/apply/docs' as Href,
};

/** Opens a step from the application screen. */
export const openStep = (router: Router, s: Step) => router.push(HREF[s]);

/**
 * After a step: the next one not filled in (in place of this one, so Back still leads to the application), or back to the application
 * screen when everything after it is done.
 */
export function nextStep(router: Router, v: ApplicationView | null, from: Step) {
  const next = STEPS.slice(STEPS.indexOf(from) + 1).find((s) => !stepDone(v, s));
  if (next) router.replace(HREF[next]);
  else router.back();
}
