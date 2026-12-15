/**
 * The cars the application offers to pick from (what drives as a taxi in Uzbekistan); "Boshqa" lets the driver write his own. The class
 * is not here: the admin sets it from the make, model and year.
 */
export const CAR_MAKES: { make: string; models: string[] }[] = [
  { make: 'Chevrolet', models: ['Cobalt', 'Nexia 3', 'Gentra', 'Lacetti', 'Spark', 'Onix', 'Malibu', 'Tracker', 'Equinox', 'Captiva', 'Tahoe', 'Damas', 'Labo'] },
  { make: 'Daewoo', models: ['Nexia', 'Matiz', 'Lacetti', 'Damas'] },
  { make: 'BYD', models: ['Chazor', 'Song Plus', 'Han', 'Seal', 'E2', 'Seagull', 'Yuan Plus'] },
  { make: 'Kia', models: ['K5', 'K8', 'Seltos', 'Sonet', 'Sportage', 'Carnival', 'Rio'] },
  { make: 'Hyundai', models: ['Elantra', 'Sonata', 'Accent', 'Tucson', 'Santa Fe', 'Creta'] },
  { make: 'Chery', models: ['Tiggo 4 Pro', 'Tiggo 7 Pro', 'Tiggo 8 Pro', 'Arrizo 8'] },
  { make: 'Toyota', models: ['Camry', 'Corolla', 'RAV4', 'Land Cruiser'] },
  { make: 'Haval', models: ['Jolion', 'H6', 'Dargo'] },
  { make: 'Lada', models: ['Vesta', 'Granta', 'Largus'] },
  { make: 'Volkswagen', models: ['Polo', 'Jetta', 'ID.4', 'ID.6'] },
  { make: 'Mercedes-Benz', models: ['E-Class', 'S-Class', 'V-Class'] },
  { make: 'Tesla', models: ['Model 3', 'Model Y'] },
];

/** The colours of the form, as the plate registry writes them (the dot shows the colour in the list). */
export const CAR_COLORS: { name: string; hex: string }[] = [
  { name: 'Oq', hex: '#FFFFFF' },
  { name: 'Qora', hex: '#111111' },
  { name: 'Kumush', hex: '#C0C4C8' },
  { name: 'Kulrang', hex: '#7A7F86' },
  { name: 'Ko‘k', hex: '#2F6BFF' },
  { name: 'Moviy', hex: '#7CC4F2' },
  { name: 'Qizil', hex: '#D93A2B' },
  { name: 'To‘q qizil', hex: '#7A1F22' },
  { name: 'Yashil', hex: '#2EBD59' },
  { name: 'Sariq', hex: '#F2C21E' },
  { name: 'Jigarrang', hex: '#7B5134' },
  { name: 'Bej', hex: '#D9C7A3' },
];

/** The years a car can be: this year (and the next model year) back to 1995. */
export const carYears = () => {
  const top = new Date().getFullYear() + 1;
  return Array.from({ length: top - 1995 + 1 }, (_, i) => top - i);
};

/** "01A123AA" -> "01 A 123 AA", "01123ABC" -> "01 123 ABC" (as on the plate); anything else is left as typed. */
export function plateText(raw: string) {
  const p = raw.toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (/^\d{2}[A-Z]/.test(p)) return [p.slice(0, 2), p.slice(2, 3), p.slice(3, 6), p.slice(6, 8)].filter(Boolean).join(' ');
  if (/^\d{3}/.test(p)) return [p.slice(0, 2), p.slice(2, 5), p.slice(5, 8)].filter(Boolean).join(' ');
  return p;
}
export const plateOk = (raw: string) => {
  const p = raw.toUpperCase().replace(/[^0-9A-Z]/g, '');
  return /^\d{2}[A-Z]\d{3}[A-Z]{2}$/.test(p) || /^\d{5}[A-Z]{3}$/.test(p);
};
