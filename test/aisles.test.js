import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aisleFor, groupByAisle } from '../js/aisles.js';

test('sorts common items into aisles', () => {
  const cases = { Milk: 'dairy', 'Ice cream': 'frozen', bananas: 'fruitveg', 'Tins of chopped tomatoes': 'cupboard', 'frozen peas': 'frozen', 'toilet roll': 'household', 'Sourdough loaf': 'bakery', 'chicken thighs': 'meatfish', Prosecco: 'drinks', 'Birthday card': 'other' };
  for (const [t, a] of Object.entries(cases)) assert.equal(aisleFor(t), a, t);
});

test('groups in shop order', () => {
  const g = groupByAisle([{ text: 'Card' }, { text: 'milk' }, { text: 'apples' }]);
  assert.deepEqual(g.map(([id]) => id), ['fruitveg', 'dairy', 'other']);
});
