import test from 'node:test';
import assert from 'node:assert/strict';
import { guessCat, newListItems, groupPack, packProgress, PACK_SETS } from '../js/packing.js';

test('categories are guessed from the item', () => {
  assert.equal(guessCat('Passports'), 'Documents & money');
  assert.equal(guessCat('Phone charger'), 'Tech');
  assert.equal(guessCat('Toothbrush'), 'Toiletries');
  assert.equal(guessCat('Suncream'), 'Toiletries');
  assert.equal(guessCat('Swimwear'), 'Beach & pool');
  assert.equal(guessCat('Pyjamas'), 'Clothes');
  assert.equal(guessCat('Calpol'), 'Medicines');
  assert.equal(guessCat('Book'), 'Other');
});

test('a new list starts with every-trip items plus chosen extras, no duplicates', () => {
  const base = [{ id: 'b1', text: 'Passports', cat: 'Documents & money' }, { id: 'b2', text: 'Toothbrush', who: 'Jess' }, { id: 'b3', text: 'Toothbrush', who: 'Lawrence' }];
  const items = newListItems(base, ['abroad', 'beach']);
  assert.equal(items.filter((i) => i.text === 'Passports').length, 1);
  assert.equal(items.filter((i) => i.text === 'Toothbrush').length, 2);
  assert.equal(items[0].baseId, 'b1');
  assert.ok(items.some((i) => i.text === 'Suncream' && !i.baseId));
  assert.equal(items.length, 3 + PACK_SETS.abroad.items.length - 1 + PACK_SETS.beach.items.length);
});

test('grouping and progress', () => {
  const items = [{ text: 'Socks', cat: 'Clothes', packed: true }, { text: 'Passports', cat: 'Documents & money' }, { text: 'Jumper', cat: 'Clothes' }];
  const g = groupPack(items);
  assert.deepEqual(g.map((x) => x.cat), ['Documents & money', 'Clothes']);
  assert.deepEqual(g[1].items.map((x) => x.text), ['Jumper', 'Socks']);
  assert.deepEqual(packProgress(items), { total: 3, packed: 1, left: 2, pct: 33 });
});
