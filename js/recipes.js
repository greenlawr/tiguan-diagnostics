// Recipes: scaling ingredient amounts, cooking times, and "not had for a while" suggestions.

export const RECIPE_TAGS = ['Quick', 'Veggie', 'Kids', 'Batch cook', 'Slow cooker', 'Fish', 'Pasta', 'Healthy', 'Treat', 'Weekend'];

const FRAC = { '½': 0.5, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 0.25, '¾': 0.75, '⅕': 0.2, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875 };
const FRAC_CHARS = Object.keys(FRAC).join('');
// A leading amount: "2", "1.5", "1 1/2", "1½", "½", "3/4", "2-3", "2 to 3"
const NUM = `(?:\\d+(?:[.,]\\d+)?(?:\\s*[${FRAC_CHARS}])?|\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|[${FRAC_CHARS}])`;
const LEAD = new RegExp(`^(\\s*)(${NUM})(?:(\\s*(?:-|–|to)\\s*)(${NUM}))?`);

export function parseAmount(s) {
  s = String(s).trim().replace(',', '.');
  let m;
  if ((m = s.match(/^(\d+)\s+(\d+)\/(\d+)$/))) return Number(m[1]) + Number(m[2]) / Number(m[3]);
  if ((m = s.match(/^(\d+)\/(\d+)$/))) return Number(m[1]) / Number(m[2]);
  if ((m = s.match(new RegExp(`^(\\d+(?:\\.\\d+)?)?\\s*([${FRAC_CHARS}])$`)))) return Number(m[1] || 0) + FRAC[m[2]];
  return Number(s);
}

/** Friendly amount: whole numbers, common fractions for small amounts, sensible rounding for big ones. */
export function formatAmount(n, metric = false) {
  if (!isFinite(n) || n <= 0) return '';
  if (metric) { // grams/ml: round to something you'd weigh
    if (n >= 100) return String(Math.round(n / 5) * 5);
    if (n >= 10) return String(Math.round(n));
    return String(Math.round(n * 10) / 10);
  }
  if (n >= 10) return String(Math.round(n));
  const whole = Math.floor(n), rest = n - whole;
  const opts = [[0, ''], [0.25, '¼'], [1 / 3, '⅓'], [0.5, '½'], [2 / 3, '⅔'], [0.75, '¾'], [1, '']];
  let best = opts[0];
  for (const o of opts) if (Math.abs(rest - o[0]) < Math.abs(rest - best[0])) best = o;
  const w = whole + (best[0] === 1 ? 1 : 0);
  if (!best[1]) return String(w || (n > 0 ? '¼' : '0'));
  return w ? `${w}${best[1]}` : best[1];
}

const WHOLE_AFTER = /^\s*(?:x|×)\s|^\s*(?:large |medium |small )?(?:tins?|cans?|packs?|packets?|eggs?|jars?|bags?|sachets?|cartons?|bottles?)\b/i;
const METRIC_AFTER = /^\s*(g|kg|ml|l|grams?|millilitres?|litres?)\b/i;
/** Scale one ingredient line by a factor ("200g mince" ×1.5 → "300g mince"). Lines without a leading amount are unchanged. */
export function scaleIngredient(line, factor) {
  const text = String(line || '');
  if (!factor || Math.abs(factor - 1) < 1e-9) return text;
  const m = text.match(LEAD);
  if (!m) return text;
  const rest = text.slice(m[0].length);
  const metric = METRIC_AFTER.test(rest);
  // Things you can only buy whole (tins, packs, eggs) round up.
  const whole = WHOLE_AFTER.test(rest);
  const amt = (v) => (whole ? String(Math.max(1, Math.ceil(v - 0.05))) : formatAmount(v, metric));
  const a = amt(parseAmount(m[2]) * factor);
  if (!a) return text;
  const b = m[4] ? amt(parseAmount(m[4]) * factor) : '';
  return `${m[1]}${a}${b ? m[3] + b : ''}${rest}`;
}
export function scaleIngredients(list, from, to) {
  const f = from > 0 && to > 0 ? to / from : 1;
  return (list || []).map((x) => scaleIngredient(x, f));
}

/** Method text → steps. Blank lines or numbered lines split steps; "## Heading" lines are kept as section headings. */
export function splitSteps(text) {
  const raw = String(text || '').replace(/\r/g, '');
  const parts = /\n\s*\n/.test(raw) ? raw.split(/\n\s*\n+/) : raw.split(/\n+/);
  return parts.map((p) => p.replace(/\s*\n\s*/g, ' ').replace(/^\s*(step\s*)?\d+[.):]\s*/i, '').trim()).filter(Boolean);
}
export function splitLines(text) {
  return String(text || '').split(/\n+/).map((t) => t.trim().replace(/^[-•*]\s*/, '')).filter(Boolean);
}

export function minutesText(m) {
  m = Number(m) || 0;
  if (!m) return '';
  const h = Math.floor(m / 60), r = m % 60;
  return h ? `${h} hr${r ? ` ${r} min` : ''}` : `${r} min`;
}
export function totalMinutes(r) { return (Number(r?.prepMins) || 0) + (Number(r?.cookMins) || 0); }

/** When each recipe was last planned, from the meal plan: Map(recipeId -> 'YYYY-MM-DD'), matching by id or title. */
export function lastPlanned(recipes, meals, today) {
  const byTitle = new Map(recipes.map((r) => [String(r.title || '').trim().toLowerCase(), r.id]));
  const last = new Map();
  for (const m of meals || []) {
    if (!m.date || m.date > today) continue;
    const id = m.recipeId || byTitle.get(String(m.title || '').trim().toLowerCase());
    if (id && (!last.has(id) || m.date > last.get(id))) last.set(id, m.date);
  }
  return last;
}

/**
 * Ideas for a day's dinner: favourites and recipes you haven't had for a while first,
 * skipping anything already planned that week or eaten in the last 7 days.
 */
export function suggestRecipes(recipes, meals, today, { weekDates = [], count = 6, tag = '' } = {}) {
  const last = lastPlanned(recipes, meals, today);
  const plannedThisWeek = new Set((meals || []).filter((m) => weekDates.includes(m.date)).map((m) => m.recipeId || String(m.title || '').trim().toLowerCase()));
  const daysSince = (id) => { const d = last.get(id); return d ? Math.round((Date.parse(today) - Date.parse(d)) / 86400000) : 9999; };
  return recipes
    .filter((r) => !tag || (r.tags || []).includes(tag))
    .filter((r) => !plannedThisWeek.has(r.id) && !plannedThisWeek.has(String(r.title || '').trim().toLowerCase()))
    .filter((r) => daysSince(r.id) >= 7)
    .map((r) => ({ r, score: Math.min(daysSince(r.id), 120) + (r.fav ? 60 : 0) }))
    .sort((a, b) => b.score - a.score || a.r.title.localeCompare(b.r.title))
    .slice(0, count)
    .map((x) => ({ ...x.r, lastHad: last.get(x.r.id) || '' }));
}

/** Filter recipes by a search (title, ingredients, tags) and a tag. Favourites first, then A–Z. */
export function filterRecipes(recipes, query = '', tag = '') {
  const q = String(query).trim().toLowerCase();
  return recipes
    .filter((r) => !tag || (tag === '★' ? r.fav : (r.tags || []).includes(tag)))
    .filter((r) => !q || [r.title, ...(r.ingredients || []), ...(r.tags || [])].some((x) => String(x).toLowerCase().includes(q)))
    .sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0) || String(a.title).localeCompare(String(b.title)));
}

const RECIPE_HOSTS = /(^|\.)(bbcgoodfood\.com|jamieoliver\.com|mobkitchen\.co\.uk|allrecipes\.com|deliciousmagazine\.co\.uk|olivemagazine\.com|nigella\.com|realfood\.tesco\.com|recipetineats\.com|budgetbytes\.com|bonappetit\.com|seriouseats\.com|simplyrecipes\.com|hellofresh\.co\.uk|gousto\.co\.uk|mindfulchef\.com|pinchofnom\.com|deliciouslyella\.com|kitchensanctuary\.com|waitrose\.com|sainsburysmagazine\.co\.uk|cooking\.nytimes\.com|thehappyfoodie\.co\.uk|taste\.com\.au|foodnetwork\.co\.uk|lovefoodhatewaste\.com|joeshealthymeals\.com|nadiyahussain\.com)$/i;
/** Does a shared link look like a recipe (so sharing it to Evergreen saves a recipe, not a parcel)? */
export function looksLikeRecipe(link) {
  try {
    const u = new URL(link);
    return RECIPE_HOSTS.test(u.hostname) || /\/recipes?\//i.test(u.pathname) || /\/food\/recipes\//.test(u.pathname);
  } catch { return false; }
}
