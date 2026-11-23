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

for (const [nom, qty] of [
  ['nulle', 0],
  ['négative', -1],
  ['non entière', 1.5],
  ['NaN', NaN],
] as const) {
  test(`une quantité ${nom} est refusée`, () => {
    assert.throws(
      () => new Cart().add('espresso', 'S', qty),
      (err) => err instanceof RangeError && /Quantité invalide/.test(err.message),
    );
  });
}

test('un ajout refusé ne modifie pas le panier', () => {
  const cart = new Cart();
  assert.throws(() => cart.add('espresso', 'S', 0), RangeError);
  assert.equal(cart.getLines().length, 0);

  cart.add('espresso', 'S', 2);
  assert.throws(() => cart.add('espresso', 'S', -1), RangeError);
  assert.equal(cart.getLines()[0].quantity, 2);
});

test('la quantité est vérifiée avant la boisson', () => {
  assert.throws(() => new Cart().add('biere', 'S', 0), RangeError);
});
