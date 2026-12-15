// The Yandex Geocoder answers turned into the apps' places (pure functions, no server): node test/unit-geo.mjs
import { yandexPlaces } from '../src/geo.js';

const fixture = { response: { GeoObjectCollection: { featureMember: [
  { GeoObject: { name: 'улица Амира Темура, 15', description: 'Мирзо-Улугбекский район, Ташкент, Узбекистан', Point: { pos: '69.2811 41.3117' }, metaDataProperty: { GeocoderMetaData: { text: 'Узбекистан, Ташкент, улица Амира Темура, 15', kind: 'house' } } } },
  { GeoObject: { name: 'Чиланзар', description: 'Ташкент, Узбекистан', Point: { pos: '69.2040 41.2750' }, metaDataProperty: { GeocoderMetaData: { text: 'Узбекистан, Ташкент, Чиланзар', kind: 'district' } } } },
  { GeoObject: { name: '', description: 'x', Point: { pos: '1 2' }, metaDataProperty: { GeocoderMetaData: { text: 'x' } } } },
  { GeoObject: { name: 'без точки', description: 'x', metaDataProperty: { GeocoderMetaData: { text: 'y' } } } },
] } } };

let bad = 0;
const check = (n, c, x) => { if (c) console.log('  ok  ' + n); else { bad++; console.log('FAIL  ' + n, JSON.stringify(x)); } };
const p = yandexPlaces(fixture);
check('two good places out of four (a nameless one and one without a point are dropped)', p.length === 2, p);
check('the name is the street and number', p[0].name === 'улица Амира Темура, 15', p[0]);
check('the address has the district and town, no country', p[0].addr === 'улица Амира Темура, 15, Мирзо-Улугбекский район, Ташкент', p[0]);
check('Yandex gives longitude first: lat and lng are the right way round', p[0].lat === 41.3117 && p[0].lng === 69.2811, p[0]);
check('ids differ between places', p[0].id !== p[1].id && p[0].id.startsWith('ya'), p.map((x) => x.id));
check('an empty answer is an empty list', yandexPlaces({}).length === 0 && yandexPlaces(null).length === 0);
console.log(bad ? bad + ' failed' : 'all passed');
process.exit(bad ? 1 : 0);
