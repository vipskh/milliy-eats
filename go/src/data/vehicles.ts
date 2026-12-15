import type { IconName } from '@/components/ui/icon-glyphs';
import { config } from '@/services/config';

/** Lighten (p>0) or darken (p<0) a hex colour — ported from the prototype. */
export const shade = (hex: string, p: number) => {
  const n = parseInt(hex.slice(1), 16);
  let r = n >> 16,
    g = (n >> 8) & 255,
    b = n & 255;
  const t = p < 0 ? 0 : 255,
    a = Math.abs(p);
  r = Math.round((t - r) * a + r);
  g = Math.round((t - g) * a + g);
  b = Math.round((t - b) * a + b);
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
};

export type VehicleKind = 'sedan' | 'hatch' | 'suv' | 'van' | 'lux' | 'exotic' | 'moto' | 'bike';

/**
 * Side-profile vehicle artwork (200×92 viewBox) as raw SVG XML — rendered with `SvgXml`.
 * Ported verbatim from the prototype's `vArt()` generator.
 */
export const vArt = (kind: VehicleKind, col: string, rim?: string) => {
  const hi = shade(col, 0.35),
    lo = shade(col, -0.35),
    R = rim || '#A9B0B8';
  const defs =
    '<defs><linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' +
    hi +
    '"/><stop offset=".55" stop-color="' +
    col +
    '"/><stop offset="1" stop-color="' +
    lo +
    '"/></linearGradient><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5E6B7A"/><stop offset=".5" stop-color="#252C35"/><stop offset="1" stop-color="#11161C"/></linearGradient><radialGradient id="r" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#F2F4F6"/><stop offset=".6" stop-color="' +
    R +
    '"/><stop offset="1" stop-color="' +
    shade(R, -0.4) +
    '"/></radialGradient><radialGradient id="s" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#000" stop-opacity=".35"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient></defs>';
  const shadow = '<ellipse cx="100" cy="82" rx="90" ry="7" fill="url(#s)"/>';
  const wheel = (cx: number, r: number) =>
    '<circle cx="' + cx + '" cy="74" r="' + r + '" fill="#15181C"/><circle cx="' +
    cx + '" cy="74" r="' + r * 0.6 +
    '" fill="url(#r)"/><circle cx="' + cx + '" cy="74" r="' + r * 0.18 + '" fill="#3A4048"/>';
  const car = (body: string, glass: string, w1: number, w2: number, wr: number, extra?: string) =>
    shadow + '<path d="' + body + '" fill="url(#b)"/><path d="' + glass + '" fill="url(#g)"/>' + (extra || '') + wheel(w1, wr) + wheel(w2, wr);
  const lights = (fx: number, fy: number, rx: number, ry: number) =>
    '<rect x="' + fx + '" y="' + fy + '" width="7" height="3.5" rx="1.75" fill="#FFF3C4"/><rect x="' + rx + '" y="' + ry +
    '" width="5" height="3.5" rx="1.75" fill="#E5383B"/>';
  const line = (d: string) => '<path d="' + d + '" fill="none" stroke="' + lo +
    '" stroke-width="1.4" opacity=".6"/>';
  let s = '';
  if (kind === 'sedan')
    s = car('M18 72C18 61 24 57 36 55L62 51C71 39 85 33 104 33L126 34C140 35 151 43 161 51L177 54C185 56 189 61 189 68L189 74L18 74Z', 'M69 51C76 41.5 87 37.5 103 37.5L123 38C133 39 141 44.5 148 51Z', 50, 152, 13, '<rect x="103" y="37" width="3.5" height="14" fill="' + col + '"/>' + line('M24 62H184') + lights(180, 58, 19, 60));
  if (kind === 'hatch')
    s = car('M18 74C18 62 22 56 32 54L56 50C66 36 82 30 104 30L122 31C134 32 142 38 150 46L176 52C184 54 187 60 187 68L187 74Z', 'M64 49C72 38.5 84 34.5 104 34.5L120 35.5C130 36.5 137 41.5 143 48Z', 50, 150, 13, '<rect x="101" y="34" width="3.5" height="15" fill="' + col + '"/>' + line('M24 62H182') + lights(178, 56, 19, 58));
  if (kind === 'suv')
    s = car('M16 74L16 58C16 52 20 49 28 48L52 46L62 30C64 27 67 26 71 26L140 26C146 26 150 28 153 33L162 46L180 49C186 50 189 54 189 60L189 74Z', 'M66 45L74 31L105 31L105 45ZM109 31L138 31C142 31 145 33 147 36L154 45L109 45Z', 50, 154, 15, '<rect x="107" y="31" width="3.5" height="14" fill="' + col + '"/>' + line('M24 60H186') + lights(181, 53, 19, 56));
  if (kind === 'van')
    s = car('M12 74L12 40C12 32 18 26 28 26L132 26C140 26 146 30 152 38L166 50L184 53C189 54 191 58 191 64L191 74Z', 'M22 31H56V46H22ZM60 31H94V46H60ZM98 31H128V46H98ZM132 31L141 31C144 31 146 33 148 35L158 47L132 47Z', 46, 158, 13, line('M16 62H188') + lights(186, 56, 13, 56));
  if (kind === 'lux')
    s = car('M12 72C12 62 18 58 30 57L64 53C74 40 90 34 110 34L132 35C146 36 158 44 168 52L182 55C190 57 192 62 192 68L192 74L12 74Z', 'M72 53C80 43 92 38.5 110 38.5L130 39C141 40 150 46 157 53Z', 46, 158, 13.5, '<rect x="111" y="38" width="3.5" height="15" fill="' + col + '"/>' + line('M18 63H188') + '<path d="M150 63H186" stroke="#C9CED6" stroke-width="1.4" opacity=".8"/>' + lights(184, 59, 13, 61));
  if (kind === 'exotic')
    s = car('M8 71C8 65 12 61 22 60L58 57C72 45 90 39 110 39L124 39C134 39 142 42 150 47L188 61C193 63 195 66 195 70L195 74L8 74Z', 'M68 56C79 47 92 43 108 43L121 43C129 43 135 45 141 49L148 55Z', 46, 160, 14, '<path d="M76 63L104 63L99 69L82 69Z" fill="#11161C" opacity=".85"/>' + line('M12 66H190') + '<path d="M176 63L192 66" stroke="#FFF3C4" stroke-width="2.5" stroke-linecap="round"/><rect x="9" y="63" width="6" height="3" rx="1.5" fill="#E5383B"/>');
  if (kind === 'moto')
    s =
      shadow +
      '<circle cx="44" cy="72" r="17" fill="none" stroke="#15181C" stroke-width="7"/><circle cx="44" cy="72" r="7" fill="url(#r)"/><circle cx="156" cy="72" r="17" fill="none" stroke="#15181C" stroke-width="7"/><circle cx="156" cy="72" r="7" fill="url(#r)"/><path d="M44 72L92 60" stroke="#2F343A" stroke-width="5" stroke-linecap="round"/><path d="M156 72L139 34" stroke="#9AA3AD" stroke-width="5" stroke-linecap="round"/><rect x="88" y="50" width="34" height="20" rx="5" fill="#4A4F56"/><path d="M70 66L120 66" stroke="#C9CED6" stroke-width="5" stroke-linecap="round"/><path d="M82 44C90 33 114 31 130 37L136 46L96 53Z" fill="url(#b)"/><path d="M52 47L68 43L72 51L56 53Z" fill="url(#b)"/><path d="M60 46C68 41 86 41 96 46L94 51L62 52Z" fill="#15181C"/><path d="M134 32L148 29" stroke="#222" stroke-width="4" stroke-linecap="round"/><circle cx="146" cy="42" r="4" fill="#FFF3C4"/>';
  if (kind === 'bike')
    s =
      shadow +
      '<circle cx="46" cy="72" r="17" fill="none" stroke="#15181C" stroke-width="4"/><circle cx="154" cy="72" r="17" fill="none" stroke="#15181C" stroke-width="4"/><circle cx="46" cy="72" r="3" fill="#8A929C"/><circle cx="154" cy="72" r="3" fill="#8A929C"/><g stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M46 72L72 72L80 48L46 72" stroke="' +
      lo +
      '" stroke-width="4"/><path d="M80 48L138 48L154 72" stroke="' +
      col +
      '" stroke-width="4.5"/><path d="M92 72L138 42" stroke="url(#b)" stroke-width="9"/><path d="M138 42L136 29L148 27" stroke="#2F343A" stroke-width="3.5"/></g><rect x="70" y="35" width="20" height="5" rx="2.5" fill="#15181C"/><circle cx="92" cy="72" r="5" fill="#2F343A"/>';
  // Unique gradient ids per artwork so several SVGs on one screen don't share
  // defs (web resolves ids document-wide).
  const uid = (kind + col + (rim || '')).replace(/[^a-zA-Z0-9]/g, '');
  const scoped = (defs + s).replace(/id="([bgrs])"/g,
  `id="$1${uid}"`).replace(/url\(#([bgrs])\)/g, `url(#$1${uid})`);
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 92">' + scoped + '</svg>';
};

/** [name, rating, trips, years, languages] */
export type Owner = [string, number, number, number, string];

export type Vehicle = {
  id: string;
  name: string;
  kind: VehicleKind;
  col: string;
  rim?: string;
  icon: IconName;
  seats: number;
  bags: number;
  power: string;
  /** Price multiplier. */
  m: number;
  /** Minutes away. */
  eta: number;
  tag: string;
  desc: string;
  feats: string[];
  model: string;
  year: number;
  colour: string;
  plate: string;
  owner: Owner;
  /** The tab of the car list it belongs to (the taxi server's delivery and cargo classes); a taxi when missing. */
  category?: 'taxi' | 'delivery' | 'cargo';
  /** SVG XML artwork. */
  art: string;
};

const RAW: Omit<Vehicle, 'art'>[] = [
  { id: 'go', name: 'Milliy Go', kind: 'sedan', col: '#C9CED6', icon: 'directions_car', seats: 4, bags: 2, power: 'Hybrid', m: 1, eta: 3, tag: 'Popular', desc: 'Affordable everyday rides', feats: ['Everyday sedans', 'Up to 4 riders', 'PIN verification'], model: 'Toyota Camry Hybrid', year: 2024, colour: 'Silver', plate: '8KRB421', owner: ['Daniel Okafor', 4.92, 3214, 5, 'English, Yoruba'] },
  { id: 'saver', name: 'Wait & Save', kind: 'sedan', col: '#E6E8EB', icon: 'savings', seats: 4, bags: 2, power: 'Gas', m: 0.82, eta: 12, tag: 'Save 18%', desc: 'Wait a little longer, pay less', feats: ['Pickup in 10-15 min', 'Same Go cars', 'Locked price'], model: 'Honda Civic', year: 2023, colour: 'White', plate: '9KCV350', owner: ['Marisol Vega', 4.89, 1840, 3, 'English, Spanish'] },
  { id: 'green', name: 'Green', kind: 'hatch', col: '#F4F6F8', icon: 'electric_car', seats: 4, bags: 2, power: 'Electric', m: 1.04, eta: 5, tag: 'Eco', desc: 'Electric and hybrid vehicles only', feats: ['Zero tailpipe emissions', 'Whisper-quiet ride', 'USB-C chargers'], model: 'Tesla Model 3', year: 2025, colour: 'Pearl White', plate: '9KEV207', owner: ['Aaron Kim', 4.95, 2210, 4, 'English, Korean'], rim: '#7FD6A0' },
  { id: 'comfort', name: 'Comfort', kind: 'sedan', col: '#2C3E66', icon: 'local_taxi', seats: 4, bags: 3, power: 'Hybrid', m: 1.32, eta: 4, tag: '', desc: 'Newer cars with extra legroom', feats: ['Extra legroom', '4.85★+ drivers', 'Quiet mode on request'], model: 'Honda Accord Touring', year: 2025, colour: 'Deep Blue', plate: '8KCF118', owner: ['Daniel Okafor', 4.92, 3214, 5, 'English, Yoruba'] },
  { id: 'xl', name: 'XL', kind: 'van', col: '#5B6470', icon: 'airport_shuttle', seats: 6, bags: 5, power: 'Hybrid', m: 1.62, eta: 6, tag: '', desc: 'Affordable rides for groups up to 6', feats: ['6 seats', 'Room for luggage', 'Sliding doors'], model: 'Toyota Sienna', year: 2024, colour: 'Graphite', plate: '8KXL552', owner: ['Priya Shah', 4.9, 2610, 6, 'English, Hindi'] },
  { id: 'black', name: 'Black', kind: 'lux', col: '#16191D', icon: 'workspace_premium', seats: 4, bags: 3, power: 'Gas', m: 2.25, eta: 7, tag: 'Premium', desc: 'Luxury sedans with top-rated drivers', feats: ['Professional drivers', 'Water & chargers', 'Leather interior'], model: 'Mercedes-Benz E-Class', year: 2025, colour: 'Obsidian Black', plate: '7KBK901', owner: ['Victor Hale', 4.97, 5120, 9, 'English, French'], rim: '#D8DCE1' },
  { id: 'blacksuv', name: 'Black SUV', kind: 'suv', col: '#1D2126', icon: 'directions_car', seats: 6, bags: 6, power: 'Gas', m: 2.9, eta: 9, tag: '', desc: 'Premium SUVs for groups up to 6', feats: ['Leather seats', '6 seats + luggage', 'Airport meet & greet'], model: 'Cadillac Escalade', year: 2025, colour: 'Black Raven', plate: '7KSV330', owner: ['Grace Lin', 4.9, 3340, 7, 'English, Mandarin'], rim: '#D8DCE1' },
  { id: 'exotic', name: 'Exotic', kind: 'exotic', col: '#FFC400', icon: 'speed', seats: 2, bags: 1, power: 'V10 Gas', m: 6.5, eta: 14, tag: 'New', desc: 'Supercar rides for the moments that matter', feats: ['Lamborghini & Ferrari', 'Driver in suit', 'Photo stops welcome'], model: 'Lamborghini Huracán EVO', year: 2024, colour: 'Giallo Yellow', plate: 'LAMBO24', owner: ['Marco Bellini', 5.0, 612, 4, 'English, Italian'], rim: '#2B2F35' },
  { id: 'moto', name: 'Moto', kind: 'moto', col: '#D7263D', icon: 'two_wheeler', seats: 1, bags: 0, power: 'Gas', m: 0.55, eta: 2, tag: 'Fastest', desc: 'Beat traffic on two wheels', feats: ['Helmet provided', '1 rider', 'Lane-splitting legal in CA'], model: 'Honda CB500F', year: 2024, colour: 'Grand Prix Red', plate: 'M22904', owner: ['Kenji Mori', 4.95, 940, 2, 'English, Japanese'] },
  { id: 'bike', name: 'E-Bike', kind: 'bike', col: '#9BCB1B', icon: 'pedal_bike', seats: 1, bags: 0, power: 'Electric', m: 0.38, eta: 3, tag: 'Cheapest', desc: 'Unlock a pedal-assist bike nearby', feats: ['Up to 20 mph assist', 'Helmet in basket', 'Park at any rack'], model: 'Milliy E-Bike Gen 3', year: 2026, colour: 'Signal Lime', plate: 'B-4471', owner: ['Milliy Fleet', 4.8, 18200, 3, 'Self-ride'] },
];

/** Delivery and cargo classes of the taxi server (Yandex Go's "Yetkazish" and cargo tabs), after the taxi classes. */
const NOBODY: Owner = ['', 0, 0, 0, ''];
const svc = (id: string, name: string, kind: VehicleKind, col: string, icon: IconName, seats: number, eta: number, tag: string, desc: string, category: 'delivery' | 'cargo', feats: string[]): Omit<Vehicle, 'art'> => ({
  id, name, kind, col, icon, seats, bags: 0, power: 'Petrol', m: 1, eta, tag, desc, feats, model: name, year: 2022, colour: '', plate: '', owner: NOBODY, category,
});
const EXTRA: Omit<Vehicle, 'art'>[] = [
  svc('courier_moto', 'Moto', 'moto', '#2F343A', 'two_wheeler', 1, 5, '', 'Fast delivery of documents and small parcels', 'delivery', ['Up to 5 kg', 'Fastest', 'Code for the receiver']),
  svc('courier_car', 'Car', 'hatch', '#5B6470', 'package_2', 3, 8, '', 'Bigger parcels, bags and boxes', 'delivery', ['Up to 30 kg', 'Boxes and bags', 'Code for the receiver']),
  svc('cargo_labo', 'Labo / Damas', 'van', '#E6E8EB', 'local_shipping', 2, 12, '', 'Small cargo: furniture, appliances', 'cargo', ['Up to 500 kg', 'Cargo space']),
  svc('cargo_gazel', 'Gazel', 'van', '#9BA3AE', 'local_shipping', 2, 15, '', 'A moving van for larger loads', 'cargo', ['Up to 1.5 t', 'Moving']),
  svc('cargo_truck', 'Truck', 'van', '#2C3E66', 'local_shipping', 2, 25, '', 'Heavy cargo and construction material', 'cargo', ['Up to 5 t', 'Loaders on request']),
];

/** The taxi classes of the taxi server: Milliy Go, Komfort, Komfort+, Elektro, Business, Premier. */
const tx = (id: string, name: string, kind: VehicleKind, col: string, seats: number, eta: number, desc: string, rim?: string): Omit<Vehicle, 'art'> => ({
  id, name, kind, col, rim, icon: 'local_taxi', seats, bags: 2, power: 'Petrol', m: 1, eta, tag: '', desc,
  feats: ['Pay the driver in cash or from the wallet'], model: name, year: 2022, colour: '', plate: '', owner: ['', 0, 0, 0, ''], category: 'taxi',
});
const TAXI6: Omit<Vehicle, 'art'>[] = [
  tx('go', 'Milliy Go', 'hatch', '#E6E8EB', 4, 4, 'The most affordable'),
  tx('comfort', 'Komfort', 'sedan', '#C9CED6', 4, 4, 'A calm ride with an experienced driver'),
  tx('comfort_plus', 'Komfort+', 'sedan', '#5B6470', 4, 6, 'Rest on a long trip'),
  // the electric class carries the "Eko" mark, as its tile on the Services tab does
  { ...tx('green', 'Elektro', 'hatch', '#F4F6F8', 4, 5, 'A trip in a modern electric car', '#7FD6A0'), tag: 'Eko' },
  tx('black', 'Business', 'sedan', '#2C3E66', 4, 7, 'Premium for every day'),
  tx('premier', 'Premier', 'lux', '#16191D', 3, 9, 'Prestigious cars', '#D8DCE1'),
];

export const VEH: Vehicle[] = (config.taxiUrl ? [...TAXI6, ...EXTRA] : RAW).map((v) => ({ ...v, art: vArt(v.kind, v.col, v.rim) }));

export const COURIER: Vehicle = {
  id: 'courier',
  name: 'Courier',
  kind: 'moto',
  col: '#2F343A',
  art: vArt('moto', '#2F343A'),
  model: 'Honda PCX',
  year: 2024,
  colour: 'Black',
  plate: 'M10021',
  owner: ['Sam Rivera', 4.97, 2300, 3, 'English'],
  bags: 1,
  power: 'Gas',
  icon: 'package_2',
  seats: 0,
  m: 0.8,
  eta: 4,
  tag: '',
  desc: 'Same-hour package delivery',
  feats: [],
};

export const vOf = (id: string) => VEH.find((v) => v.id === id) ?? COURIER;

/** Car description shown for the assigned driver per vehicle class: [model, colour]. */
export const CARS: Record<string, [string, string]> = {
  exotic: ['Lamborghini Huracán', 'Giallo'],
  bike: ['Milliy E-Bike', 'Lime'],
  saver: ['Toyota Camry', 'Silver'],
  blacksuv: ['Cadillac Escalade', 'Black'],
  go: ['Toyota Camry', 'Silver'],
  green: ['Tesla Model 3', 'White'],
  comfort: ['Honda Accord', 'Black'],
  xl: ['Toyota Sienna', 'Grey'],
  black: ['Mercedes E-Class', 'Black'],
  moto: ['Honda PCX', 'Red'],
  courier: ['Honda PCX', 'Red'],
};

/** "Black Honda Accord" */
export const carLabel = (vid: string) => {
  const c = CARS[vid] ?? CARS.go;
  return c[1] + ' ' + c[0];
};

/** The assigned driver in the prototype. */
export const DRIVER = {
  /** The taxi server's booking he drives (his profile asks for his compliments with it); 0 in the offline demo. */
  bid: 0,
  name: 'Daniel Okafor',
  first: 'Daniel',
  ini: 'DO',
  rating: '4.92',
  plate: '8KRB421',
  trips: '3,214 trips',
  tripsN: '3,214',
  since: '5 yrs',
  pin: '4821',
  /** What the PIN row says (a delivery's code is told to the courier by the receiver). */
  pinText: 'Share your PIN before you get in',
  /** The pictures of the driver and his car (with the taxi server). */
  photo: '',
  carPhoto: '',
};
