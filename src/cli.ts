// Usage : node src/cli.ts espresso:M:2 latte:L
import { Cart } from './cart.ts';
import { formatTicket } from './format.ts';
import type { Size } from './catalog.ts';

const cart = new Cart();
for (const arg of process.argv.slice(2)) {
  const [id, size = 'S', qty = '1'] = arg.split(':');
  cart.add(id, size as Size, Number(qty));
}
console.log(formatTicket(cart));
