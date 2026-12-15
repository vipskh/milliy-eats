import { fmtT, ini, parseT } from '@/lib/format';
import { carLabel, vOf } from './vehicles';

export type TripStatus = 'done' | 'canceled';

export type Trip = {
  id: string;
  dest: string;
  addr: string;
  from: string;
  date: string;
  time: string;
  endTime: string;
  /** Vehicle id. */
  vid: string;
  veh: string;
  driver: string;
  dini: string;
  car: string;
  plate: string;
  fare: number;
  fee: number;
  disc: number;
  tip: number;
  km: number;
  dur: number;
  status: TripStatus;
  pay: string;
  /** Total charged. */
  price: number;
  /** When it ended (unix seconds; the taxi server's trips): a lost item can be reported for 7 days after. */
  at?: number;
};

type Row = [string, string, string, string, string, string, string, number, number, number, number, number, TripStatus];

const ROWS: Row[] = [
  ['t1', 'Ferry Building', '1 Ferry Building, Embarcadero', 'Fri, Oct 16', '9:12 AM', 'comfort', 'Ana Ruiz', 16.4, 3.28, 2, 5.8, 19, 'done'],
  ['t2', 'Work', '535 Mission St, Floor 9', 'Thu, Oct 15', '8:40 AM', 'go', 'Marcus Lee', 12.1, 0, 0, 4.2, 16, 'done'],
  ['t3', 'SFO International Airport', 'Terminal 2 Departures', 'Wed, Oct 14', '5:05 AM', 'xl', 'Priya Shah', 46.8, 5, 8, 21.4, 31, 'done'],
  ['t4', 'Chase Center', '1 Warriors Way', 'Sun, Oct 11', '6:48 PM', 'go', '', 0, 0, 0, 3.9, 0, 'canceled'],
  ['t5', 'Tartine Manufactory', '595 Alabama St', 'Fri, Oct 9', '11:20 AM', 'moto', 'Kenji Mori', 6.9, 0, 1, 2.1, 8, 'done'],
];

export const SEED_TRIPS: Trip[] = ROWS.map((a) => {
  const [id, dest, addr, date, time, vid, driver, fare, disc, tip, km, dur, status] = a;
  const fee = status === 'done' ? 2.1 : 0;
  return {
    id,
    dest,
    addr,
    from: '2190 Mission St',
    date,
    time,
    endTime: fmtT(parseT(time) + dur),
    vid,
    veh: vOf(vid).name,
    driver,
    dini: driver ? ini(driver) : '',
    car: carLabel(vid),
    plate: '7' + id.toUpperCase() + 'K' + (300 + Math.round(km * 10)),
    fare,
    fee,
    disc,
    tip,
    km,
    dur,
    status,
    pay: 'Visa •••• 4242',
    price: fare + fee - disc + tip,
  };
});

export type Upcoming = { id: string; dest: string; when: string; veh: string; price: string };

export const SEED_UPCOMING: Upcoming[] = [
  { id: 'u1', dest: 'SFO International Airport', when: 'Tue, Oct 20 · 6:00 AM', veh: 'XL', price: '$52.10' },
];

/** Fare breakdown rows used by trip details and receipts. */
export const fareRows = (t: Trip) => [
  { l: 'Trip fare', v: t.fare },
  { l: 'Booking fee', v: t.fee },
  ...(t.disc ? [{ l: 'Promotion', v: -t.disc }] : []),
  ...(t.tip ? [{ l: 'Tip', v: t.tip }] : []),
];
