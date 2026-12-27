// Packing lists: "every trip" items copied into each new list, optional trip-type extras,
// grouping by category and progress.

export const PACK_CATS = ['Documents & money', 'Clothes', 'Toiletries', 'Medicines', 'Tech', 'Kids', 'Dog', 'Beach & pool', 'Snow', 'Other'];

const CAT_WORDS = [
  ['Documents & money', /passport|ticket|boarding|visa|esta|ghic|ehic|insurance|licen[cs]e|cash|euros|dollars|currency|card|wallet|itinerary|booking/],
  ['Medicines', /medic|tablet|pill|paracetamol|ibuprofen|calpol|piriton|antihistamine|plaster|first aid|inhaler|prescription|rennie|imodium|travel sick|insect repellent|mosquito/],
  ['Toiletries', /tooth|floss|deodorant|shampoo|conditioner|shower gel|razor|shav|make ?up|moisturi[sz]er|cleanser|hairbrush|comb|hair ?(dryer|tie|bobble)|perfume|aftershave|contact lens|lens solution|sun[- ]?cream|spf|after[- ]?sun|lip balm|tampon|sanitary|nail|tweezers|wash ?bag/],
  ['Tech', /charger|cable|plug|adapter|adaptor|phone|ipad|tablet\b|kindle|laptop|headphone|earphone|airpods|power ?bank|camera|watch|battery|usb/],
  ['Kids', /nappy|nappies|wipes|dummy|dummies|bottle|formula|buggy|pushchair|car seat|travel cot|muslin|toy|teddy|colouring|baby/],
  ['Dog', /\bdog\b|lead|harness|poo bag|dog food|dog bowl|dog bed|kibble|treats/],
  ['Beach & pool', /swim|bikini|trunks|goggles|beach|flip[- ]?flop|sandals|sunglasses|sun[- ]?hat|kaftan|inflatable|snorkel|towel/],
  ['Snow', /ski|salopettes|thermal|base ?layer|glove|mitten|goggle|helmet|neck ?warmer|balaclava|snow/],
  ['Clothes', /shirt|t-shirt|tee\b|tops?\b|jumper|hoodie|fleece|cardigan|jacket|coat|trouser|jeans|shorts|skirt|dress|pyjama|pjs|sock|underwear|pants|knickers|bra|shoe|trainer|boots|belt|hat|scarf|leggings|suit|tie\b|swimwear/],
];
/** Best-guess category for an item from its name. */
export function guessCat(text) {
  const t = String(text || '').toLowerCase();
  for (const [cat, re] of CAT_WORDS) if (re.test(t)) return cat;
  return 'Other';
}

/** Optional extras by trip type, offered when making a new list. */
export const PACK_SETS = {
  beach: { label: '☀️ Beach / sun', items: ['Suncream', 'After-sun', 'Swimwear', 'Sunglasses', 'Sun hats', 'Flip-flops', 'Beach towels', 'Insect repellent'] },
  city: { label: '🏙️ City break', items: ['Comfy walking shoes', 'Small day bag', 'Umbrella', 'Power bank'] },
  ski: { label: '⛷️ Ski', items: ['Ski jackets', 'Salopettes', 'Thermals', 'Ski gloves', 'Goggles', 'Helmets', 'Neck warmers', 'Lip balm with SPF'] },
  camping: { label: '⛺ Camping', items: ['Tent', 'Sleeping bags', 'Roll mats', 'Head torches', 'Camping stove & gas', 'Mugs & cutlery', 'Bin bags'] },
  abroad: { label: '✈️ Abroad', items: ['Passports', 'Travel insurance details', 'GHIC cards', 'Plug adapters', 'Euros / currency', 'Boarding passes'] },
  baby: { label: '👶 Little ones', items: ['Nappies', 'Wipes', 'Change mat', 'Calpol', 'Favourite teddy', 'Snacks', 'Travel cot', 'Buggy'] },
  dog: { label: '🐶 Taking the dog', items: ['Dog food', 'Dog bowls', 'Lead & harness', 'Poo bags', 'Dog bed', 'Dog towel', 'Vaccination record'] },
  work: { label: '💼 Work trip', items: ['Laptop & charger', 'Work pass', 'Smart shoes', 'Notebook'] },
};

const norm = (s) => String(s || '').trim().toLowerCase();

/**
 * Items for a brand new list: every "every trip" item, then any chosen extras that aren't already there.
 * base: [{id, text, cat, who}] → [{text, cat, who, baseId?}]
 */
export function newListItems(base = [], setKeys = []) {
  const out = [], seen = new Set();
  for (const b of base) {
    if (!b.text || seen.has(norm(b.text) + '|' + (b.who || ''))) continue;
    seen.add(norm(b.text) + '|' + (b.who || ''));
    out.push({ text: b.text.trim(), cat: b.cat || guessCat(b.text), who: b.who || '', baseId: b.id });
  }
  const texts = new Set(out.map((x) => norm(x.text)));
  for (const k of setKeys) for (const t of PACK_SETS[k]?.items || []) {
    if (texts.has(norm(t))) continue;
    texts.add(norm(t));
    out.push({ text: t, cat: guessCat(t), who: '' });
  }
  return out;
}

/** Group items by category in the standard order, then by text. */
export function groupPack(items) {
  const groups = new Map();
  for (const it of items) {
    const c = PACK_CATS.includes(it.cat) ? it.cat : 'Other';
    if (!groups.has(c)) groups.set(c, []);
    groups.get(c).push(it);
  }
  return PACK_CATS.filter((c) => groups.has(c)).map((c) => ({ cat: c, items: groups.get(c).sort((a, b) => (a.packed === b.packed ? norm(a.text).localeCompare(norm(b.text)) : a.packed ? 1 : -1)) }));
}

export function packProgress(items) {
  const total = items.length, packed = items.filter((i) => i.packed).length;
  return { total, packed, left: total - packed, pct: total ? Math.round((packed / total) * 100) : 0 };
}
