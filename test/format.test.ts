import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatPrice } from '../src/format.ts';

test('formatPrice affiche les centimes sur deux chiffres', () => {
  assert.equal(formatPrice(350), '3,50 €');
  assert.equal(formatPrice(205), '2,05 €');
  assert.equal(formatPrice(0), '0,00 €');
});
