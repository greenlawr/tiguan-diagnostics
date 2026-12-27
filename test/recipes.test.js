import test from 'node:test';
import assert from 'node:assert/strict';
import { scaleIngredient, scaleIngredients, formatAmount, parseAmount, splitSteps, minutesText, suggestRecipes, filterRecipes, looksLikeRecipe, lastPlanned } from '../js/recipes.js';
import { parseRecipeHtml, isoMinutes, cleanText, fetchRecipe } from '../sync-worker/recipe.js';

test('amounts parse and format', () => {
  assert.equal(parseAmount('1 1/2'), 1.5);
  assert.equal(parseAmount('½'), 0.5);
  assert.equal(parseAmount('1½'), 1.5);
  assert.equal(parseAmount('3/4'), 0.75);
  assert.equal(formatAmount(1.5), '1½');
  assert.equal(formatAmount(0.75), '¾');
  assert.equal(formatAmount(3), '3');
  assert.equal(formatAmount(333, true), '335');
});

test('ingredients scale', () => {
  assert.equal(scaleIngredient('200g beef mince', 1.5), '300g beef mince');
  assert.equal(scaleIngredient('2 onions, chopped', 2), '4 onions, chopped');
  assert.equal(scaleIngredient('1 tbsp olive oil', 0.5), '½ tbsp olive oil');
  assert.equal(scaleIngredient('½ lemon', 2), '1 lemon');
  assert.equal(scaleIngredient('2-3 garlic cloves', 2), '4-6 garlic cloves');
  assert.equal(scaleIngredient('400ml coconut milk', 0.5), '200ml coconut milk');
  assert.equal(scaleIngredient('Salt and pepper', 2), 'Salt and pepper');
  assert.equal(scaleIngredient('1 x 400g tin chopped tomatoes', 2), '2 x 400g tin chopped tomatoes');
  assert.equal(scaleIngredient('1 x 400g tin chopped tomatoes', 1.5), '2 x 400g tin chopped tomatoes');
  assert.equal(scaleIngredient('3 eggs', 0.5), '2 eggs');
  assert.deepEqual(scaleIngredients(['2 eggs', 'pinch of salt'], 4, 2), ['1 eggs', 'pinch of salt']);
});

test('method splits into steps', () => {
  assert.deepEqual(splitSteps('1. Fry the onion.\n2. Add mince.'), ['Fry the onion.', 'Add mince.']);
  assert.deepEqual(splitSteps('Fry the onion\nuntil soft.\n\nAdd the mince.'), ['Fry the onion until soft.', 'Add the mince.']);
  assert.equal(minutesText(95), '1 hr 35 min');
  assert.equal(minutesText(20), '20 min');
});

test('suggestions skip recent and favour forgotten favourites', () => {
  const recipes = [{ id: 'a', title: 'Chilli' }, { id: 'b', title: 'Curry', fav: true }, { id: 'c', title: 'Pie' }, { id: 'd', title: 'Risotto' }];
  const meals = [{ date: '2026-12-24', title: 'Chilli' }, { date: '2026-10-01', recipeId: 'c' }, { date: '2026-12-01', recipeId: 'b' }, { date: '2026-12-30', recipeId: 'd' }];
  const s = suggestRecipes(recipes, meals, '2026-12-27', { weekDates: ['2026-12-28', '2026-12-29', '2026-12-30'] });
  assert.deepEqual(s.map((r) => r.id), ['c', 'b']); // chilli too recent, risotto already planned this week
  assert.equal(lastPlanned(recipes, meals, '2026-12-27').get('a'), '2026-12-24');
  assert.deepEqual(filterRecipes(recipes, 'pie').map((r) => r.id), ['c']);
  assert.deepEqual(filterRecipes(recipes, '', '★').map((r) => r.id), ['b']);
});

test('recipe links are recognised', () => {
  assert.ok(looksLikeRecipe('https://www.bbcgoodfood.com/recipes/easy-chilli'));
  assert.ok(looksLikeRecipe('https://www.bbc.co.uk/food/recipes/chilli_con_carne_67875'));
  assert.ok(!looksLikeRecipe('https://www.royalmail.com/track-your-item#/tracking-results/AB123'));
});

test('server reads schema.org recipes', () => {
  assert.equal(isoMinutes('PT1H30M'), 90);
  assert.equal(isoMinutes('PT20M'), 20);
  assert.equal(cleanText('Fish &amp; chips&nbsp;<b>now</b> &#8211; ok'), 'Fish & chips now – ok');
  const html = `<html><head><script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebPage","name":"x"},{"@type":["Recipe"],"name":"Easy chilli con carne","image":[{"url":"/img/small.jpg","width":200},{"url":"/img/big.jpg","width":1200}],"recipeYield":"Serves 4","prepTime":"PT10M","cookTime":"PT50M","recipeIngredient":["1 tbsp oil","500g lean beef mince","400g can kidney beans"],"recipeInstructions":[{"@type":"HowToSection","name":"For the chilli","itemListElement":[{"@type":"HowToStep","text":"Heat the oil &amp; fry."},{"@type":"HowToStep","text":"<p>Add the mince.</p>"}]}],"suitableForDiet":[]}]}</script></head></html>`;
  const r = parseRecipeHtml(html, 'https://www.example.co.uk/recipes/chilli');
  assert.equal(r.title, 'Easy chilli con carne');
  assert.equal(r.servings, 4);
  assert.equal(r.prepMins, 10); assert.equal(r.cookMins, 50);
  assert.equal(r.image, 'https://www.example.co.uk/img/big.jpg');
  assert.deepEqual(r.ingredients, ['1 tbsp oil', '500g lean beef mince', '400g can kidney beans']);
  assert.deepEqual(r.method, ['## For the chilli', 'Heat the oil & fry.', 'Add the mince.']);
  const plain = parseRecipeHtml(`<script type='application/ld+json'>[{"@type":"Recipe","name":"Soup","recipeYield":["2","2 bowls"],"totalTime":"PT25M","recipeIngredient":["1 leek"],"recipeInstructions":"1. Chop.\\n2. Simmer.","keywords":"vegetarian, soup"}]</script>`);
  assert.deepEqual(plain.method, ['Chop.', 'Simmer.']);
  assert.deepEqual(plain.tags, ['Veggie', 'Quick']);
  assert.equal(plain.servings, 2);
  assert.equal(parseRecipeHtml('<html>no recipe</html>'), null);
});

test('server refuses odd links and inlines the photo', async () => {
  assert.equal((await fetchRecipe('http://127.0.0.1/x')).status, 400);
  assert.equal((await fetchRecipe('file:///etc/passwd')).status, 400);
  assert.equal((await fetchRecipe('nonsense')).status, 400);
  const page = `<script type="application/ld+json">{"@type":"Recipe","name":"Toast","image":"https://img.example.com/t.jpg","recipeIngredient":["2 slices bread"],"recipeInstructions":["Toast it."]}</script>`;
  const fake = async (u) => u.includes('img.') ? new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/jpeg' } }) : new Response(page, { headers: { 'content-type': 'text/html' } });
  const r = await fetchRecipe('https://www.example.com/recipes/toast', fake);
  assert.equal(r.body.title, 'Toast');
  assert.equal(r.body.imageData, 'data:image/jpeg;base64,AQID');
  assert.equal(r.body.image, undefined);
  const none = await fetchRecipe('https://www.example.com/blog', async () => new Response('<p>hi</p>'));
  assert.equal(none.status, 404);
});
