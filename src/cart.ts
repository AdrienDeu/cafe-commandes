import { findDrink, SIZE_EXTRA, type Size } from './catalog.ts';

export interface Line {
  drinkId: string;
  size: Size;
  quantity: number;
}

export class Cart {
  private lines: Line[] = [];

  add(drinkId: string, size: Size = 'S', quantity = 1): void {
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new RangeError(`Quantité invalide : ${quantity} (entier ≥ 1 attendu)`);
    }
    if (!findDrink(drinkId)) {
      throw new Error(`Boisson inconnue : ${drinkId}`);
    }
    const existing = this.lines.find((l) => l.drinkId === drinkId && l.size === size);
    if (existing) {
      existing.quantity += quantity;
    } else {
      this.lines.push({ drinkId, size, quantity });
    }
  }

  remove(drinkId: string, size: Size = 'S'): void {
    this.lines = this.lines.filter((l) => !(l.drinkId === drinkId && l.size === size));
  }

  getLines(): readonly Line[] {
    return this.lines;
  }

  linePrice(line: Line): number {
    const drink = findDrink(line.drinkId)!;
    return (drink.basePrice + SIZE_EXTRA[line.size]) * line.quantity;
  }

  /** Total en centimes. */
  total(): number {
    return this.lines.reduce((sum, l) => sum + this.linePrice(l), 0);
  }
}
