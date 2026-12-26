// Groups shopping-list items by supermarket aisle, from the words in them.
// Simple keyword matching (UK names); anything unknown goes under "Other".

export const AISLES = [
  ['fruitveg', '🥦 Fruit & veg', 'apple banana orange lemon lime grape pear peach plum berry berries strawberr raspberr blueberr melon mango pineapple kiwi avocado tomato potato onion garlic carrot broccoli cauliflower cabbage lettuce salad spinach kale cucumber pepper courgette aubergine mushroom leek celery sweetcorn peas beans parsnip swede sprout ginger chilli herbs coriander parsley basil mint rocket spring onion beetroot squash pumpkin'],
  ['bakery', '🥖 Bakery', 'bread loaf roll rolls bagel baguette croissant wrap wraps pitta naan crumpet muffin teacake brioche sourdough cake'],
  ['meatfish', '🥩 Meat & fish', 'chicken beef pork lamb mince steak sausage bacon ham turkey gammon burger salmon cod tuna prawn prawns fish haddock mackerel chorizo salami pepperoni duck'],
  ['dairy', '🧀 Dairy & eggs', 'milk butter cheese cheddar mozzarella parmesan yoghurt yogurt cream egg eggs creme fraiche custard margarine halloumi feta'],
  ['chilled', '🥡 Chilled', 'hummus houmous dip pizza fresh pasta quiche coleslaw pate tofu ready meal juice smoothie'],
  ['frozen', '🧊 Frozen', 'frozen ice cream ice lolly chips fish fingers'],
  ['cupboard', '🥫 Cupboard', 'pasta rice noodles flour sugar oil vinegar salt stock gravy tin tinned soup beans baked tomatoes passata sauce ketchup mayo mayonnaise mustard jam honey marmalade peanut butter spread cereal porridge oats granola tea coffee cocoa biscuits crisps nuts raisins spice spices herbs dried lentils chickpeas couscous stock cubes baking'],
  ['drinks', '🥤 Drinks', 'water squash cola lemonade beer wine prosecco champagne gin vodka whisky rum cider tonic fizzy drink drinks'],
  ['household', '🧽 Household', 'toilet roll loo roll kitchen roll bin bag bin bags washing up liquid dishwasher tablet tablets detergent laundry fabric softener bleach cleaner sponge sponges foil cling film batteries bulb light bulb'],
  ['toiletries', '🧴 Toiletries & baby', 'shampoo conditioner soap shower gel toothpaste toothbrush deodorant razor tissues plasters paracetamol ibuprofen nappies wipes sun cream suncream cotton'],
  ['pet', '🐾 Pet', 'dog food cat food pet litter treats'],
];
const OTHER = ['other', '🛒 Other'];

const RULES = AISLES.map(([id, label, words]) => ({ id, label, words: words.split(' ').filter(Boolean) }));
// Phrases checked first, so "ice cream" beats "cream" and "tinned tomatoes" isn't veg.
const FIXED = { frozen: 'frozen', tinned: 'cupboard', tins: 'cupboard', 'tin of': 'cupboard', watermelon: 'fruitveg', 'ice cream': 'frozen', 'fish fingers': 'frozen', 'dog food': 'pet', 'cat food': 'pet', 'peanut butter': 'cupboard', 'baked beans': 'cupboard', 'toilet roll': 'household', 'loo roll': 'household', 'kitchen roll': 'household', 'washing up liquid': 'household', 'bin bags': 'household', 'sun cream': 'toiletries', 'spring onion': 'fruitveg', 'fresh pasta': 'chilled', 'ready meal': 'chilled', 'creme fraiche': 'dairy', 'light bulb': 'household', 'stock cubes': 'cupboard' };

export function aisleFor(text) {
  const t = ' ' + String(text || '').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  for (const [phrase, id] of Object.entries(FIXED)) if (t.includes(' ' + phrase)) return id;
  for (const r of RULES) for (const w of r.words) if (t.includes(' ' + w)) return r.id;
  return OTHER[0];
}
export function aisleLabel(id) { const r = RULES.find((x) => x.id === id); return r ? r.label : OTHER[1]; }
export const AISLE_ORDER = [...RULES.map((r) => r.id), OTHER[0]];

/** [[aisleId, items]] in shop order; items keep their given order. */
export function groupByAisle(items) {
  const groups = new Map();
  for (const it of items) {
    const id = it.aisle && AISLE_ORDER.includes(it.aisle) ? it.aisle : aisleFor(it.text);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(it);
  }
  return AISLE_ORDER.filter((id) => groups.has(id)).map((id) => [id, groups.get(id)]);
}
