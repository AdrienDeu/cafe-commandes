import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Cart } from '../src/cart.ts';

test('un panier vide vaut 0', () => {
  assert.equal(new Cart().total(), 0);
});

test('le prix dépend de la taille', () => {
  const cart = new Cart();
  cart.add('latte', 'L');
  assert.equal(cart.total(), 450);
});

test('deux ajouts identiques fusionnent la ligne', () => {
  const cart = new Cart();
  cart.add('espresso', 'S', 1);
  cart.add('espresso', 'S', 2);
  assert.equal(cart.getLines().length, 1);
  assert.equal(cart.total(), 540);
});

test('une boisson inconnue est refusée', () => {
  assert.throws(() => new Cart().add('biere'), /inconnue/);
});
