import { useEffect, useState } from 'react';

import { taxi, taxiOn } from '@/services/taxi';

/** A car class of the taxi server (the admin's list): taxi, delivery or cargo. */
export type ServerClass = { id: string; name: string; category: 'taxi' | 'delivery' | 'cargo' };

let cache: ServerClass[] | null = null;

/**
 * The classes a driver can work in, from the server (so a courier or a Labo can be chosen too, not only the taxi classes). Asked once;
 * null until it comes (the screens fall back to the built-in list).
 */
export function useServerClasses() {
  const [list, setList] = useState<ServerClass[] | null>(cache);
  useEffect(() => {
    if (cache || !taxiOn) return;
    taxi
      .classes()
      .then((r) => {
        cache = r.car_models.map((m) => ({ id: m.id, name: m.name, category: m.category === 'delivery' || m.category === 'cargo' ? m.category : 'taxi' }));
        setList(cache);
      })
      .catch(() => {});
  }, []);
  return list;
}
