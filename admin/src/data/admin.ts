import type { IconName } from '@/components/ui/icon-glyphs';

export type ATripStatus = 'Requested' | 'Arriving' | 'On trip' | 'Completed' | 'Canceled';

export type ATrip = {
  id: string;
  rider: string;
  driver: string;
  veh: string;
  status: ATripStatus;
  from: string;
  to: string;
  fare: number;
  eta: string;
  /** Live mode (the taxi server): the booking's number. */
  bid?: number;
};

export const A_TRIPS: ATrip[] = (
  [
    ['KR-20931', 'Maya Chen', 'Daniel Okafor', 'Comfort', 'On trip', '2190 Mission St', 'Ferry Building', 18.4, '8 min'],
    ['KR-20928', 'Leo Park', 'Ana Ruiz', 'Milliy Go', 'Arriving', '600 Guerrero St', 'Chase Center', 14.1, '3 min'],
    ['KR-20925', 'Priya Nair', 'Marcus Lee', 'XL', 'On trip', 'SFO Terminal 2', '1 Market St', 52.3, '21 min'],
    ['KR-20922', 'Sam Ortiz', 'Unassigned', 'Black', 'Requested', 'Fairmont Hotel', 'SFMOMA', 31, 'Matching'],
    ['KR-20917', 'Hannah Wolfe', 'Kenji Mori', 'Moto', 'Completed', 'Dolores Park', 'Tartine Manufactory', 6.9, 'Done'],
    ['KR-20910', 'Diego Alvarez', 'Priya Shah', 'Comfort', 'Canceled', 'Union Square', 'Oracle Park', 5, 'Fee'],
  ] as const
).map((a) => ({ id: a[0], rider: a[1], driver: a[2], veh: a[3], status: a[4], from: a[5], to: a[6], fare: a[7], eta: a[8] }));

export type ADriverStatus = 'On trip' | 'Online' | 'Offline' | 'Pending';

export type ADriver = {
  name: string;
  car: string;
  rating: number;
  status: ADriverStatus;
  trips: number;
  /** Acceptance %. */
  acc: number;
  /** Earnings today. */
  earn: number;
  /** Live mode (the taxi server): the driver's user id, phone, balance and the checked documents. */
  uid?: number;
  phone?: string;
  balance?: number;
  /** Live mode: blocked by the admin (shown as Offline). */
  blocked?: boolean;
  /** Live mode: the subscription ran out while subscriptions are on (gets no orders). */
  subExpired?: boolean;
  docs?: { label: string; ok: boolean; detail: string }[];
};

export const A_DRIVERS: ADriver[] = (
  [
    ['Daniel Okafor', 'Toyota Camry · 8KRB421', 4.92, 'On trip', 3214, 96, 412.5],
    ['Ana Ruiz', 'Honda Accord · 7KRT118', 4.88, 'Online', 2140, 93, 318.2],
    ['Marcus Lee', 'Toyota Prius · 6KMB903', 4.81, 'On trip', 1876, 89, 287],
    ['Kenji Mori', 'Honda PCX · M2290', 4.95, 'Online', 940, 98, 164.8],
    ['Priya Shah', 'Toyota Sienna · 8KXL552', 4.9, 'Offline', 2610, 94, 0],
    ['Jordan Blake', 'Tesla Model 3 · 9KEV207', 0, 'Pending', 0, 0, 0],
  ] as const
).map((a) => ({ name: a[0], car: a[1], rating: a[2], status: a[3], trips: a[4], acc: a[5], earn: a[6] }));

export type AOrder = {
  no: string;
  rest: string;
  who: string;
  items: string;
  total: number;
  step: number;
  /** Live mode (the taxi server): the order's id and its status. */
  oid?: number;
  st?: string;
};

export const A_ORDERS: AOrder[] = (
  [
    ['KE-5531', 'Forno Rosso', 'Maya C.', 'Hot Honey Pepperoni ×2', 33.4, 0],
    ['KE-5529', 'Smash Lab', 'Leo P.', 'Double Smash, Fries', 24.9, 1],
    ['KE-5527', 'Spice Route', 'Priya N.', 'Lamb Biryani', 19.8, 1],
    ['KE-5524', 'Nonna’s Table', 'Sam O.', 'Carbonara, Lasagne', 31.2, 2],
    ['KE-5520', 'Sugar & Smoke', 'Ava K.', 'Cheesecake ×3', 24.5, 3],
  ] as const
).map((a) => ({ no: a[0], rest: a[1], who: a[2], items: a[3], total: a[4], step: a[5] }));

export const OSTAT = ['New', 'Preparing', 'Picked up', 'Delivered'] as const;

export type ATicket = { t: string; who: string; pri: 'High' | 'Medium' | 'Low'; time: string; icon: IconName; /** Live mode: the report's id. */ rid?: number };

export const A_TICKETS: ATicket[] = [
  { t: 'Charged twice for a trip', who: 'Leo Park', pri: 'High', time: '4 min ago', icon: 'credit_card' },
  { t: 'Item missing from order KE-5512', who: 'Ava Kim', pri: 'Medium', time: '12 min ago', icon: 'remove_shopping_cart' },
  { t: 'Driver took a longer route', who: 'Hannah Wolfe', pri: 'Low', time: '38 min ago', icon: 'alt_route' },
  { t: 'Lost item: black backpack', who: 'Diego Alvarez', pri: 'High', time: '1 h ago', icon: 'backpack' },
];

/** [name, rating, trips, tier] */
export const A_RIDERS: [string, string, string, string][] = [
  ['Maya Chen', '4.89', '214 trips', 'Pass member'],
  ['Leo Park', '4.72', '88 trips', 'Regular'],
  ['Priya Nair', '4.95', '430 trips', 'Pass member'],
  ['Sam Ortiz', '4.61', '12 trips', 'New'],
  ['Hannah Wolfe', '4.90', '156 trips', 'Regular'],
];

/** Surge zones: [name, multiplier]. */
export const ZONES: [string, number][] = [
  ['Mission', 1.0],
  ['SoMa', 1.4],
  ['Downtown', 1.8],
  ['Airport', 1.2],
  ['Marina', 1.0],
];

/** Trips per hour, as % of peak: [label, value]. */
export const HOURS: [string, number][] = [
  ['2p', 38],
  ['3p', 44],
  ['4p', 61],
  ['5p', 88],
  ['6p', 100],
  ['7p', 92],
  ['8p', 70],
  ['9p', 52],
];

export type APromo = { code: string; t: string; uses: string; on: boolean };

export const A_PROMOS: APromo[] = [
  { code: 'FALL20', t: '20% off 3 rides', uses: '1,284', on: true },
  { code: 'AIRPORT5', t: '$5 off airport', uses: '612', on: true },
  { code: 'EATSFREE', t: '$0 delivery fee', uses: '2,031', on: false },
];

export const A_KPIS: [string, string, string, IconName][] = [
  ['Trips today', '12,480', '+8.2%', 'route'],
  ['Gross bookings', '$284.6k', '+5.1%', 'payments'],
  ['Drivers online', '1,936', '+124', 'badge'],
  ['Eats orders', '4,212', '+11.4%', 'restaurant'],
];

export const A_ALERTS: [IconName, string, string, 'warn' | 'err' | 'info'][] = [
  ['bolt', 'Surge 1.8× in Downtown', 'Demand up 42% vs last hour', 'warn'],
  ['report', '2 high-priority tickets', 'Billing and lost item', 'err'],
  ['how_to_reg', '1 driver awaiting approval', 'Jordan Blake · documents uploaded', 'info'],
];
