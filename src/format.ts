import type { Cart } from './cart.ts';
import { findDrink } from './catalog.ts';

/** 350 -> "3,50 €" */
export function formatPrice(cents: number): string {
  const euros = Math.floor(cents / 100);
  const rest = String(cents % 100).padStart(2, '0');
  return `${euros},${rest} €`;
}

export function formatTicket(cart: Cart): string {
  const lines = cart.getLines().map((l) => {
    const name = findDrink(l.drinkId)!.name;
    return `${l.quantity} x ${name} (${l.size})`.padEnd(30) + formatPrice(cart.linePrice(l));
  });
  return [...lines, '-'.repeat(38), 'TOTAL'.padEnd(30) + formatPrice(cart.total())].join('\n');
}
