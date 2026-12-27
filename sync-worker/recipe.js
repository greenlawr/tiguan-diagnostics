// Save a recipe from a web page.
// Most recipe sites (BBC Good Food, Jamie Oliver, Mob, Guardian, Allrecipes…) publish
// the recipe in a standard machine-readable block (schema.org "Recipe" JSON-LD) for
// search engines. This reads that block, so no site-specific scraping is needed.
// Only the page link reaches the server; nothing is stored.

const MAX_PAGE = 4_000_000;
const MAX_IMAGE = 3_000_000;
const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Mobile Safari/537.36';

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', frac12: '½', frac14: '¼', frac34: '¾', deg: '°', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…', eacute: 'é', egrave: 'è', times: '×' };
export function cleanText(s) {
  return String(s ?? '')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z0-9]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
    .replace(/[ \t\u00a0]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
}

/** ISO 8601 duration (PT1H30M) → minutes, or 0. */
export function isoMinutes(d) {
  const m = String(d || '').match(/^P(?:(\d+)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:\d+(?:\.\d+)?S)?)?$/i);
  if (!m) return 0;
  return Math.round((Number(m[1] || 0) * 1440) + (Number(m[2] || 0) * 60) + Number(m[3] || 0));
}

const isType = (o, t) => o && typeof o === 'object' && [].concat(o['@type'] || []).some((x) => String(x).toLowerCase() === t);
function findRecipe(node, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 6) return null;
  if (Array.isArray(node)) { for (const n of node) { const r = findRecipe(n, depth + 1); if (r) return r; } return null; }
  if (isType(node, 'recipe')) return node;
  for (const k of ['@graph', 'mainEntity', 'mainEntityOfPage', 'itemListElement', 'item']) {
    const r = findRecipe(node[k], depth + 1);
    if (r) return r;
  }
  return null;
}

function imageUrl(img) {
  if (!img) return '';
  if (typeof img === 'string') return img;
  if (Array.isArray(img)) {
    // Prefer the widest one when sizes are given, else the first.
    const objs = img.filter((x) => x && typeof x === 'object' && x.url);
    if (objs.length) return objs.sort((a, b) => (Number(b.width) || 0) - (Number(a.width) || 0))[0].url;
    return imageUrl(img[0]);
  }
  return img.url || img.contentUrl || '';
}

function steps(instr, out = []) {
  if (!instr) return out;
  if (typeof instr === 'string') {
    for (const line of cleanText(instr).split(/\n+/)) { const t = line.replace(/^\s*(step\s*)?\d+[.):]?\s+/i, '').trim(); if (t) out.push(t); }
    return out;
  }
  if (Array.isArray(instr)) { for (const i of instr) steps(i, out); return out; }
  if (typeof instr === 'object') {
    if (isType(instr, 'howtosection')) {
      if (instr.name) out.push(`## ${cleanText(instr.name)}`);
      return steps(instr.itemListElement, out);
    }
    if (instr.itemListElement) return steps(instr.itemListElement, out);
    const t = cleanText(instr.text || instr.name || '');
    if (t) out.push(t);
  }
  return out;
}

function servings(y) {
  const v = Array.isArray(y) ? y.find((x) => /\d/.test(String(x))) ?? y[0] : y;
  const n = String(v ?? '').match(/\d+/);
  return n ? Math.min(50, Number(n[0])) : 0;
}

/** Pull the recipe out of a page's HTML. Returns null if there isn't one. */
export function parseRecipeHtml(html, pageUrl = '') {
  const blocks = [...String(html).matchAll(/<script[^>]*type=["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  let r = null;
  for (const b of blocks) {
    let data;
    try { data = JSON.parse(b.trim()); } catch {
      try { data = JSON.parse(b.trim().replace(/[\u0000-\u001f]+/g, ' ')); } catch { continue; }
    }
    r = findRecipe(data);
    if (r) break;
  }
  if (!r) return null;
  const abs = (u) => { try { return u ? new URL(u, pageUrl || undefined).toString() : ''; } catch { return ''; } };
  const ingredients = [].concat(r.recipeIngredient || r.ingredients || []).map((x) => cleanText(x)).filter(Boolean).slice(0, 80);
  const method = steps(r.recipeInstructions).slice(0, 60);
  const prep = isoMinutes(r.prepTime), cook = isoMinutes(r.cookTime), total = isoMinutes(r.totalTime);
  const cats = [].concat(r.recipeCategory || [], r.recipeCuisine || []).flatMap((x) => String(x).split(',')).map((x) => cleanText(x)).filter(Boolean);
  const kw = [].concat(r.keywords || []).flatMap((x) => String(x).split(',')).map((x) => cleanText(x).toLowerCase());
  const diet = [].concat(r.suitableForDiet || []).map((x) => String(x).toLowerCase());
  const tags = [];
  if (diet.some((d) => /vegetarian|vegan/.test(d)) || kw.some((k) => /^(vegetarian|vegan|veggie)$/.test(k))) tags.push('Veggie');
  if ((total || prep + cook) && (total || prep + cook) <= 30) tags.push('Quick');
  return {
    title: cleanText(r.name || '').slice(0, 120),
    image: abs(imageUrl(r.image)),
    servings: servings(r.recipeYield),
    prepMins: prep,
    cookMins: cook || (total && total > prep ? total - prep : 0),
    ingredients,
    method,
    tags,
    categories: [...new Set(cats)].slice(0, 4),
    source: pageUrl,
  };
}

function hostOk(u) {
  if (!/^https?:$/.test(u.protocol)) return false;
  const h = u.hostname.toLowerCase();
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || !h.includes('.')) return false;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h) || h.includes(':') || h.startsWith('[')) return false; // no bare IP addresses
  return true;
}

function toBase64(buf) {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

async function limitedText(res, max) {
  const reader = res.body.getReader();
  const chunks = []; let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) { reader.cancel(); break; }
    chunks.push(value);
  }
  const all = new Uint8Array(chunks.reduce((a, c) => a + c.length, 0));
  let o = 0; for (const c of chunks) { all.set(c, o); o += c.length; }
  return new TextDecoder().decode(all);
}

/** GET /info/recipe?url=… → the recipe, with its photo inlined so the phone never contacts the site. */
export async function fetchRecipe(link, fetchImpl = fetch) {
  let u;
  try { u = new URL(String(link).trim()); } catch { return { status: 400, body: { error: 'that doesn\'t look like a web link' } }; }
  if (!hostOk(u)) return { status: 400, body: { error: 'that link can\'t be used' } };
  const res = await fetchImpl(u.toString(), { redirect: 'follow', headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'en-GB,en;q=0.9' }, signal: AbortSignal.timeout(12000) });
  if (!res.ok) return { status: 502, body: { error: `the website said ${res.status} — it may block apps from reading it; add this one by hand` } };
  const html = await limitedText(res, MAX_PAGE);
  const recipe = parseRecipeHtml(html, res.url || u.toString());
  if (!recipe || (!recipe.ingredients.length && !recipe.method.length)) return { status: 404, body: { error: 'couldn\'t find a recipe on that page — add it by hand instead' } };
  if (recipe.image) {
    try {
      const iu = new URL(recipe.image);
      if (hostOk(iu)) {
        const ir = await fetchImpl(iu.toString(), { headers: { 'User-Agent': UA, Accept: 'image/*' }, signal: AbortSignal.timeout(8000) });
        const type = (ir.headers.get('content-type') || '').split(';')[0];
        const len = Number(ir.headers.get('content-length') || 0);
        if (ir.ok && /^image\/(jpeg|png|webp|gif|avif)$/.test(type) && len <= MAX_IMAGE) {
          const buf = await ir.arrayBuffer();
          if (buf.byteLength <= MAX_IMAGE) recipe.imageData = `data:${type};base64,${toBase64(buf)}`;
        }
      }
    } catch { /* recipe without a photo is fine */ }
  }
  delete recipe.image;
  return { body: recipe };
}
