import type { IconName } from '@/components/ui/icon-glyphs';

/** Unsplash image URL helper from the prototype. */
export const U = (id: string, w = 800) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=80`;

export type Diet = 'Vegetarian' | 'Vegan' | 'Gluten-free' | 'Halal';

export type Restaurant = {
  id: string;
  name: string;
  cuisine: string;
  cat: string;
  rating: number;
  reviews: number;
  tmin: number;
  tmax: number;
  /** "20-30" */
  time: string;
  fee: number;
  /** 1-3 ($-$$$) */
  price: number;
  /** km */
  dist: number;
  img: string;
  promo: string;
  diet: Diet[];
  addr: string;
  hours: string;
  logo: IconName;
  /** The smallest order in so'm (Eats on the server; the offline demo has none). */
  minOrder?: number;
  /** The restaurant's own logo picture (Eats on the server); without it the `logo` icon is drawn. */
  logoImg?: string;
  /** Eats on the server: the customer may come for the food himself. */
  pickup?: boolean;
};

type RRow = [string, string, string, string, number, number, number, number, number, number, number, string, string, Diet[], string, string, IconName];

const RROWS: RRow[] = [
  ['forno', 'Forno Rosso', 'Pizza · Italian', 'Pizza', 4.8, 2140, 20, 30, 0, 2, 1.2, '1579751626657-72bc17010498', 'Free delivery', ['Vegetarian'], '120 Valencia St', '11:00 AM – 11:00 PM', 'local_pizza'],
  ['smash', 'Smash Lab', 'Burgers · American', 'Burgers', 4.7, 1420, 15, 25, 1.49, 2, 0.8, '1568901346375-23c9450c58cd', '$5 off $25+', ['Halal'], '2001 Mission St', '11:30 AM – 1:00 AM', 'lunch_dining'],
  ['sakura', 'Sakura Omakase', 'Sushi · Japanese', 'Sushi', 4.8, 980, 30, 45, 2.49, 3, 3.4, '1579871494447-9811cf80d66c', 'Free miso soup', ['Gluten-free'], '455 Hayes St', '5:30 PM – 10:00 PM', 'set_meal'],
  ['nonna', 'Nonna’s Table', 'Pasta · Italian', 'Pasta', 4.9, 870, 25, 35, 0.99, 3, 2.1, '1621996346565-e3dbc646d9a9', '', ['Vegetarian'], '3200 22nd St', '5:00 PM – 10:30 PM', 'dinner_dining'],
  ['spice', 'Spice Route', 'Indian · Curry', 'Indian', 4.6, 1130, 25, 40, 1.99, 2, 2.6, '1565557623262-b51c2513a641', '20% off', ['Vegetarian', 'Vegan', 'Halal', 'Gluten-free'], '598 Guerrero St', '12:00 PM – 10:00 PM', 'ramen_dining'],
  ['taco', 'La Taqueria Roja', 'Tacos · Mexican', 'Mexican', 4.6, 1890, 10, 20, 0, 1, 0.4, '1565299585323-38d6b0865b47', '2 for $8 tacos', ['Halal', 'Gluten-free'], '2889 Mission St', '10:00 AM – 2:00 AM', 'local_dining'],
  ['verde', 'Verde Bowls', 'Healthy · Salads', 'Healthy', 4.7, 760, 15, 25, 0.99, 2, 0.6, '1512621776951-a57141f2eefd', '', ['Vegetarian', 'Vegan', 'Gluten-free'], '2299 Mission St', '10:00 AM – 9:00 PM', 'eco'],
  ['sugar', 'Sugar & Smoke', 'Desserts · Bakery', 'Dessert', 4.9, 640, 15, 20, 0, 2, 1.0, '1606313564200-e75d5e30476c', '', ['Vegetarian'], '1801 Valencia St', '8:00 AM – 9:00 PM', 'cake'],
  ['grind', 'Daily Grind', 'Coffee · Pastries', 'Coffee', 4.8, 520, 10, 15, 0.49, 1, 0.3, '1509042239860-f550ce710b93', '', ['Vegetarian', 'Vegan'], '2175 Mission St', '6:30 AM – 6:00 PM', 'coffee'],
  ['market', 'Mission Fresh Market', 'Grocery · Essentials', 'Grocery', 4.5, 410, 25, 40, 2.99, 1, 1.5, '1542838132-92c53300491e', '$0 fee over $35', ['Vegetarian', 'Vegan', 'Gluten-free', 'Halal'], '2240 Folsom St', '7:00 AM – 11:00 PM', 'shopping_basket'],
];

export const RESTS: Restaurant[] = RROWS.map((a) => ({
  id: a[0],
  name: a[1],
  cuisine: a[2],
  cat: a[3],
  rating: a[4],
  reviews: a[5],
  tmin: a[6],
  tmax: a[7],
  time: a[6] + '-' + a[7],
  fee: a[8],
  price: a[9],
  dist: a[10],
  img: U(a[11]),
  promo: a[12],
  diet: a[13],
  addr: a[14],
  hours: a[15],
  logo: a[16],
}));

export type Dish = {
  id: string;
  /** Restaurant id. */
  rid: string;
  /** Menu section. */
  sec: string;
  name: string;
  price: number;
  img: string;
  desc: string;
  tag: string;
  kcal: number;
  /** Space separated: v vg gf sp */
  flags: string;
  /** Eats on the server: the dish's section id and its place in the menu (the live updates move and rename by them). */
  secId?: number | null;
  sort?: number;
};

type DRow = [string, string, string, string, number, string, string, string, number, string];

const DROWS: DRow[] = [
  ['marg', 'forno', 'Popular', 'Margherita', 12.5, '1574071318508-1cdbab80d002', 'San Marzano tomato, fior di latte, basil and olive oil on a 48-hour dough.', 'Popular', 820, 'v'],
  ['pep', 'forno', 'Popular', 'Hot Honey Pepperoni', 14.5, '1628840042765-356cda07504e', 'Cup-and-char pepperoni, mozzarella and chili-infused wildflower honey.', 'Spicy', 940, 'sp'],
  ['funghi', 'forno', 'Pizzas', 'Truffle Funghi', 15.5, '1565299624946-b28f40a0ae38', 'Wild mushrooms, taleggio, thyme and black truffle oil on a white base.', 'New', 880, 'v'],
  ['diavola', 'forno', 'Pizzas', 'Diavola', 14, '', 'Spicy salami, Calabrian chili, smoked mozzarella, oregano.', '', 910, 'sp'],
  ['quattro', 'forno', 'Pizzas', 'Quattro Formaggi', 15, '', 'Mozzarella, gorgonzola, fontina and parmigiano.', '', 960, 'v'],
  ['knots', 'forno', 'Sides', 'Garlic Knots', 6, '', 'Six knots tossed in garlic butter and parmesan, marinara on the side.', '', 420, 'v'],
  ['caesar', 'forno', 'Sides', 'Little Gem Caesar', 9, '', 'Little gem, anchovy dressing, sourdough crumbs, parmigiano.', '', 380, ''],
  ['tiramisu', 'forno', 'Desserts', 'Tiramisu', 8, '', 'Espresso-soaked savoiardi, mascarpone cream, cocoa.', 'Popular', 450, 'v'],
  ['pellegrino', 'forno', 'Drinks', 'San Pellegrino', 3, '', 'Sparkling mineral water, 500 ml.', '', 0, 'vg gf'],
  ['brisket', 'smash', 'Popular', 'Smoked Brisket Burger', 14, '1553979459-d2229ba7433b', 'Twelve-hour brisket, aged cheddar, pickled onion and smoky mayo.', 'Popular', 1040, ''],
  ['dsmash', 'smash', 'Popular', 'Double Smash', 13.5, '1586190848861-99aa4a171e90', 'Two crispy-edged patties, American cheese, house pickles, Lab sauce.', '', 980, ''],
  ['classic', 'smash', 'Burgers', 'Classic Cheeseburger', 12, '1571091718767-18b5b1457add', 'Dry-aged beef, cheddar, butter lettuce, tomato, sesame bun.', '', 890, ''],
  ['nash', 'smash', 'Burgers', 'Nashville Hot Chicken', 13, '', 'Fried thigh, hot oil, slaw, pickles, brioche.', 'Spicy', 910, 'sp'],
  ['fries', 'smash', 'Sides', 'Truffle Parmesan Fries', 6.5, '1573080496219-bb080dd4f877', 'Hand-cut fries, truffle oil, parmesan and parsley with aioli.', '', 480, 'v'],
  ['wings', 'smash', 'Sides', 'Crispy Wings', 9.5, '1567620832903-9fc6debc209f', 'Double-fried wings in hot honey or garlic-parmesan.', '', 620, 'sp'],
  ['shake', 'smash', 'Drinks', 'Vanilla Bean Shake', 6.5, '', 'Thick vanilla shake with whipped cream.', '', 640, 'v'],
  ['omakase', 'sakura', 'Popular', 'Chef’s Omakase · 12 pc', 48, '1579871494447-9811cf80d66c', 'Twelve pieces of the day’s best fish, chosen by our chef.', 'Popular', 720, 'gf'],
  ['nigiri', 'sakura', 'Popular', 'Salmon Nigiri · 2 pc', 7, '', 'Ora King salmon over seasoned rice.', '', 140, 'gf'],
  ['dragon', 'sakura', 'Rolls', 'Dragon Roll', 16, '', 'Shrimp tempura, cucumber, avocado and eel sauce.', '', 540, ''],
  ['spicytuna', 'sakura', 'Rolls', 'Spicy Tuna Roll', 12, '', 'Bluefin tuna, spicy mayo, scallion, sesame.', 'Spicy', 410, 'sp'],
  ['edamame', 'sakura', 'Starters', 'Sea Salt Edamame', 5, '', 'Steamed soybeans with flaky salt.', '', 190, 'vg gf'],
  ['miso', 'sakura', 'Starters', 'Miso Soup', 4, '', 'White miso, tofu, wakame, scallion.', '', 80, 'v'],
  ['matcha', 'sakura', 'Desserts', 'Matcha Ice Cream', 6, '', 'House-churned with ceremonial-grade matcha.', '', 260, 'v gf'],
  ['carb', 'nonna', 'Popular', 'Spaghetti Carbonara', 13, '1612874742237-6526221588e3', 'Bronze-cut spaghetti, crisp guanciale, egg yolk, pecorino.', 'Popular', 720, ''],
  ['lasagne', 'nonna', 'Popular', 'Wood-Oven Lasagne', 14, '1574894709920-11b28e7367e3', 'Slow-cooked beef ragù, béchamel and parmigiano.', '', 910, ''],
  ['risotto', 'nonna', 'Mains', 'Prawn & Salmon Risotto', 16.5, '1476124369491-e7addf5db371', 'Creamy carnaroli with seared salmon, tiger prawns and lemon.', 'New', 690, 'gf'],
  ['pesto', 'nonna', 'Mains', 'Trofie al Pesto', 13.5, '', 'Hand-rolled trofie, Genovese basil pesto, green beans, potato.', '', 650, 'v'],
  ['burrata', 'nonna', 'Starters', 'Burrata & Heirloom Tomato', 12, '', 'Creamy burrata, heirloom tomatoes, basil oil, focaccia.', '', 520, 'v'],
  ['panna', 'nonna', 'Desserts', 'Vanilla Panna Cotta', 7.5, '', 'Silky panna cotta with macerated berries.', '', 380, 'v gf'],
  ['handi', 'spice', 'Popular', 'Chicken Handi', 13.5, '1603894584373-5ac82b2ae398', 'Charred chicken in a rich tomato-spice sauce, saffron rice.', 'Popular', 840, 'gf'],
  ['biryani', 'spice', 'Popular', 'Lamb Biryani', 14.5, '1563379091339-03b21ab4a4f8', 'Fragrant basmati layered with slow-spiced lamb and mint.', '', 790, 'gf'],
  ['paneer', 'spice', 'Mains', 'Paneer Tikka Masala', 12.5, '', 'Smoky paneer in a creamy tomato masala.', '', 760, 'v gf'],
  ['dal', 'spice', 'Mains', 'Dal Makhani', 10.5, '', 'Black lentils slow-cooked overnight with butter and cream.', '', 620, 'v gf'],
  ['ramen', 'spice', 'Mains', 'Spiced Ramen', 13, '1569718212165-3a8278d5f624', 'Rich chicken broth, springy noodles, jammy egg, chili oil.', 'Spicy', 650, 'sp'],
  ['naan', 'spice', 'Sides', 'Garlic Naan', 3.5, '', 'Tandoor-baked with garlic butter and coriander.', '', 280, 'v'],
  ['lassi', 'spice', 'Drinks', 'Mango Lassi', 4.5, '', 'Alphonso mango, yoghurt, cardamom.', '', 230, 'v gf'],
  ['pastor', 'taco', 'Popular', 'Al Pastor Tacos · 3', 9.5, '1565299585323-38d6b0865b47', 'Spit-roasted pork, pineapple, onion, cilantro on corn tortillas.', 'Popular', 560, 'gf'],
  ['burrito', 'taco', 'Popular', 'Carne Asada Burrito', 12.5, '', 'Grilled steak, rice, black beans, pico, crema.', '', 980, ''],
  ['birria', 'taco', 'Mains', 'Birria Quesatacos', 13, '', 'Braised beef, melted cheese, consommé for dipping.', 'Spicy', 870, 'sp'],
  ['vbowl', 'taco', 'Mains', 'Veggie Burrito Bowl', 11, '', 'Fajita veg, rice, beans, guac, salsa verde.', '', 640, 'vg gf'],
  ['guac', 'taco', 'Sides', 'Chips & Guacamole', 6.5, '', 'Fresh-fried chips with chunky guacamole.', '', 480, 'vg gf'],
  ['horchata', 'taco', 'Drinks', 'Horchata', 4, '', 'Rice, cinnamon, vanilla — served cold.', '', 210, 'v'],
  ['harvest', 'verde', 'Popular', 'Harvest Bowl', 13.5, '1512621776951-a57141f2eefd', 'Roasted sweet potato, kale, quinoa, chickpeas, tahini.', 'Popular', 610, 'vg gf'],
  ['salmonbowl', 'verde', 'Popular', 'Miso Salmon Bowl', 15, '1546069901-ba9599a7e63c', 'Glazed salmon, brown rice, edamame, cucumber, sesame.', '', 690, 'gf'],
  ['greek', 'verde', 'Salads', 'Greek Salad', 11, '1540189549336-e6e99c3679fe', 'Tomato, cucumber, olives, feta, oregano vinaigrette.', '', 420, 'v gf'],
  ['falafel', 'verde', 'Wraps', 'Falafel Wrap', 10.5, '', 'Crispy falafel, hummus, pickles, herbs.', '', 580, 'vg'],
  ['green', 'verde', 'Drinks', 'Green Machine Smoothie', 7, '', 'Spinach, mango, banana, ginger, oat milk.', '', 260, 'vg gf'],
  ['cheesecake', 'sugar', 'Popular', 'Blueberry Cheesecake', 7.5, '1567171466295-4afa63d45416', 'Dense New York cheesecake with wild blueberry topping.', 'Popular', 520, 'v'],
  ['gateau', 'sugar', 'Popular', 'Chocolate Gateau', 8, '1578985545062-69928b1d9587', 'Dark chocolate sponge, ganache and vanilla cream.', '', 610, 'v'],
  ['pavlova', 'sugar', 'Cakes', 'Berry Pavlova', 8.5, '1565958011703-44f9829ba187', 'Crisp meringue, whipped cream, seasonal berries.', 'New', 380, 'v gf'],
  ['cookie', 'sugar', 'Bakes', 'Brown Butter Cookie', 3.5, '', 'Chewy, salty, with dark chocolate chunks.', '', 290, 'v'],
  ['almond', 'sugar', 'Bakes', 'Almond Croissant', 4.75, '', 'Twice-baked with frangipane and toasted almonds.', '', 420, 'v'],
  ['latte', 'grind', 'Popular', 'Oat Milk Latte', 5.5, '1509042239860-f550ce710b93', 'Double ristretto with silky oat milk.', 'Popular', 140, 'vg'],
  ['coldbrew', 'grind', 'Popular', 'Cold Brew', 4.75, '', 'Steeped 18 hours, smooth and chocolatey.', '', 5, 'vg gf'],
  ['cappu', 'grind', 'Coffee', 'Cappuccino', 4.5, '', 'Equal parts espresso, milk and foam.', '', 110, 'v gf'],
  ['matchal', 'grind', 'Coffee', 'Matcha Latte', 5.75, '', 'Ceremonial matcha whisked with your choice of milk.', '', 160, 'v gf'],
  ['butter', 'grind', 'Pastries', 'Butter Croissant', 4, '', 'Laminated for three days.', '', 310, 'v'],
  ['cinnamon', 'grind', 'Pastries', 'Cinnamon Knot', 4.5, '', 'Soft knot with brown sugar, a little cinnamon.', '', 340, 'v'],
  ['bananas', 'market', 'Produce', 'Organic Bananas · bunch', 2.49, '', 'About 6 bananas, Fair Trade.', '', 0, 'vg gf'],
  ['avocado', 'market', 'Produce', 'Hass Avocados · 4', 5.99, '', 'Ripe and ready to eat.', '', 0, 'vg gf'],
  ['eggs', 'market', 'Dairy & eggs', 'Free-range Eggs · 12', 6.49, '', 'Pasture-raised, large brown eggs.', '', 0, 'v gf'],
  ['oatmilk', 'market', 'Dairy & eggs', 'Oat Milk · 1 L', 4.29, '', 'Barista edition, unsweetened.', '', 0, 'vg'],
  ['sourdough', 'market', 'Bakery', 'Sourdough Loaf', 6.99, '', 'Baked this morning in the Mission.', '', 0, 'vg'],
  ['beans', 'market', 'Pantry', 'Coffee Beans · 340 g', 13.99, '', 'Daily Grind house blend, whole bean.', '', 0, 'vg gf'],
];

export const DISHES: Dish[] = DROWS.map((a) => ({
  id: a[0],
  rid: a[1],
  sec: a[2],
  name: a[3],
  price: a[4],
  img: a[5] ? U(a[5], 600) : '',
  desc: a[6],
  tag: a[7],
  kcal: a[8],
  flags: a[9],
}));

const NO_REST: Restaurant = { id: '', name: '', cuisine: '', cat: '', rating: 0, reviews: 0, tmin: 0, tmax: 0, time: '', fee: 0, price: 1, dist: 0, img: '', promo: '', diet: [], addr: '', hours: '', logo: 'restaurant' };
const NO_DISH: Dish = { id: '', rid: '', sec: '', name: '', price: 0, img: '', desc: '', tag: '', kcal: 0, flags: '' };
export const restById = (id: string) => RESTS.find((r) => r.id === id) ?? RESTS[0] ?? NO_REST;
export const dishById = (id: string) => DISHES.find((d) => d.id === id) ?? DISHES[0] ?? NO_DISH;

export const ECATS: [string, IconName][] = [
  ['All', 'restaurant'],
  ['Pizza', 'local_pizza'],
  ['Burgers', 'lunch_dining'],
  ['Sushi', 'set_meal'],
  ['Pasta', 'dinner_dining'],
  ['Indian', 'ramen_dining'],
  ['Mexican', 'local_dining'],
  ['Healthy', 'eco'],
  ['Dessert', 'cake'],
  ['Coffee', 'coffee'],
  ['Grocery', 'shopping_basket'],
];

/** Extras per restaurant category: [key, label, price]. */
export const EXMAP: Record<string, [string, string, number][]> = {
  Pizza: [['cheese', 'Extra mozzarella', 1.5], ['chili', 'Calabrian chili oil', 0.8], ['dip', 'Garlic dip', 1]],
  Burgers: [['bacon', 'Smoked bacon', 2], ['patty', 'Extra patty', 3.5], ['avo', 'Avocado', 1.75]],
  Sushi: [['ginger', 'Extra pickled ginger', 0.5], ['mayo', 'Spicy mayo', 0.75], ['eel', 'Eel sauce', 0.75]],
  Pasta: [['parm', 'Extra parmigiano', 1], ['bread', 'Garlic bread', 3.5], ['burrata', 'Add burrata', 4.5]],
  Indian: [['naan', 'Garlic naan', 3.5], ['raita', 'Cucumber raita', 2], ['rice', 'Extra rice', 2.5]],
  Mexican: [['guac', 'Guacamole', 2], ['crema', 'Sour cream', 0.75], ['jal', 'Pickled jalapeños', 0.5]],
  Healthy: [['avo', 'Avocado', 1.75], ['protein', 'Extra protein', 3.5], ['feta', 'Feta', 1.25]],
  Dessert: [['scoop', 'Vanilla ice cream', 2.5], ['berries', 'Fresh berries', 1.5]],
  Coffee: [['oat', 'Oat milk', 0.75], ['shot', 'Extra shot', 1], ['vanilla', 'Vanilla syrup', 0.6]],
  Grocery: [],
};

export const FLAGL: Record<string, string> = { v: 'Vegetarian', vg: 'Vegan', gf: 'Gluten-free', sp: 'Spicy' };

/** [name, stars, text ({d} → first dish), when] */
export const REVIEWS: [string, number, string, string][] = [
  ['Priya N.', 5, 'Arrived hot and fast. The {d} is a must-order.', '2 days ago'],
  ['Marcus B.', 5, 'Generous portions and really careful packaging.', 'Last week'],
  ['Hannah W.', 4, 'Consistently good — my weekly go-to around here.', '2 weeks ago'],
];

export const ESORTS = ['Recommended', 'Rating', 'Delivery time', 'Distance', 'Delivery fee'] as const;
export type ESort = (typeof ESORTS)[number];

/** Size options for a dish: [label, price delta]. */
export const sizesOf = (d: Dish): [string, number][] => {
  const so = SRV_OPTS[d.id];
  if (so) return so.sizes.length ? so.sizes.map((x): [string, number] => [x.label, x.delta]) : [['Regular', 0]];
  const r = restById(d.rid);
  if (r.cat === 'Pizza' && (d.sec === 'Popular' || d.sec === 'Pizzas')) return [['10"', -2], ['12"', 0], ['14"', 3]];
  if (r.cat === 'Coffee' && d.sec !== 'Pastries') return [['Small', 0], ['Medium', 0.75], ['Large', 1.5]];
  if (d.sec === 'Drinks') return [['Regular', 0], ['Large', 1.5]];
  if (r.cat === 'Grocery' || r.cat === 'Dessert' || ['Pastries', 'Desserts', 'Starters', 'Sides'].includes(d.sec)) return [['Regular', 0]];
  return [['Regular', 0], ['Large', 3]];
};

export const extrasOf = (d: Dish): [string, string, number][] => {
  const so = SRV_OPTS[d.id];
  if (so) return so.extras.map((x): [string, string, number] => [String(x.id), x.label, x.price]);
  const r = restById(d.rid);
  return d.sec === 'Drinks' && r.cat !== 'Coffee' ? [] : EXMAP[r.cat] ?? [];
};

export const hasSpice = (d: Dish) =>
  !SRV_OPTS[d.id] && (
  /sp/.test(d.flags) ||
  (['Indian', 'Mexican'].includes(restById(d.rid).cat) && !['Drinks', 'Desserts', 'Sides'].includes(d.sec)));

/** Order tracking steps: [title, subtitle, icon]. */
export const ESTEPS: [string, string, IconName][] = [
  ['Order confirmed', 'The restaurant accepted your order', 'receipt_long'],
  ['Preparing your food', 'The kitchen is cooking now', 'skillet'],
  ['Sam picked it up', 'Your courier is on the way', 'two_wheeler'],
  ['Delivered', 'Left at your door · enjoy!', 'home'],
];
/** The same four steps for a pickup order (Eats on the server): no courier, the customer comes when it is ready. */
export const ESTEPS_PICKUP: [string, string, IconName][] = [
  ['Order confirmed', 'The restaurant accepted your order', 'receipt_long'],
  ['Preparing your food', 'The kitchen is cooking now', 'skillet'],
  ['Ready for pickup', 'Come to the restaurant and take it', 'storefront'],
  ['Picked up', 'Enjoy your meal!', 'check_circle'],
];

/** Courier route on the order-tracking map, in % of the map box. */
export const EPATH: [number, number][] = [
  [16, 80],
  [30, 80],
  [30, 44],
  [68, 44],
  [68, 20],
  [84, 20],
];

export type EatsOrder = {
  /** The server's order id (Eats on the taxi server); the offline demo has none. */
  id?: number;
  no: string;
  rest: string;
  items: string;
  total: number;
  date: string;
  status: 'Delivered' | 'On the way' | 'Cancelled';
  img: string;
};

export const SEED_ORDERS: EatsOrder[] = [
  { no: 'KE-5498', rest: 'Smash Lab', items: 'Double Smash, Truffle Fries', total: 24.9, date: 'Sat, Oct 17', status: 'Delivered', img: U('1568901346375-23c9450c58cd', 300) },
  { no: 'KE-5461', rest: 'Spice Route', items: 'Chicken Handi, Garlic Naan', total: 21.4, date: 'Tue, Oct 13', status: 'Delivered', img: U('1565557623262-b51c2513a641', 300) },
];

/** Promo carousel on Eats home. */
export const EATS_OFFERS = [
  { t: '$0 delivery fee', s: 'Forno Rosso · on orders over $20', rid: 'forno' },
  { t: 'Free miso soup', s: 'Sakura Omakase · with any roll', rid: 'sakura' },
  { t: '20% off curries', s: 'Spice Route · this week only', rid: 'spice' },
  { t: '2 for $8 tacos', s: 'La Taqueria Roja · until 2 AM', rid: 'taco' },
];

// ─── Eats on the taxi server ─────────────────────────────────────────────────────
/** Per dish (by id): the server's size and extra options with their ids, which an order sends back. */
export const SRV_OPTS: Record<string, { sizes: { id: number; label: string; delta: number }[]; extras: { id: number; label: string; price: number }[] }> = {};

/** A restaurant's reviews from the server, as [name, stars, text, when] like the demo's REVIEWS. */
const SRV_REVIEWS: Record<string, [string, number, string, string][]> = {};
let SERVER_DATA = false;
export const reviewsOf = (rid: string): [string, number, string, string][] => SRV_REVIEWS[rid] ?? (SERVER_DATA ? [] : REVIEWS);
export const markServerData = () => {
  SERVER_DATA = true;
};
export const setServerReviews = (rid: string, rows: [string, number, string, string][]) => {
  SRV_REVIEWS[rid] = rows;
};

/** Replaces the restaurants, the category chips and the offers with the server's. Menus are loaded per restaurant (applyServerMenu). */
export function applyServerCatalogue(rests: Restaurant[], cats: [string, IconName][], offers: { t: string; s: string; rid: string }[]) {
  RESTS.splice(0, RESTS.length, ...rests);
  ECATS.splice(0, ECATS.length, ...cats);
  EATS_OFFERS.splice(0, EATS_OFFERS.length, ...offers);
}

/** Puts one restaurant's dishes in place of its old ones, and remembers the options of each. */
export function applyServerMenu(rid: string, dishes: Dish[], opts: typeof SRV_OPTS) {
  for (let i = DISHES.length - 1; i >= 0; i--) if (DISHES[i].rid === rid) DISHES.splice(i, 1);
  DISHES.push(...dishes);
  Object.assign(SRV_OPTS, opts);
}

/** In server mode the offline demo's restaurants, dishes and sample orders are cleared before the real ones come. */
export function clearDemo() {
  markServerData();
  RESTS.length = 0;
  DISHES.length = 0;
  EATS_OFFERS.length = 0;
  SEED_ORDERS.length = 0;
}
