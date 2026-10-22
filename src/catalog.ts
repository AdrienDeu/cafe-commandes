// Catalogue des boissons. Les prix sont en centimes pour éviter les erreurs d'arrondi.
export type Size = 'S' | 'M' | 'L';

export interface Drink {
  id: string;
  name: string;
  basePrice: number; // centimes, taille S
}

export const SIZE_EXTRA: Record<Size, number> = { S: 0, M: 50, L: 100 };

export const CATALOG: Drink[] = [
  { id: 'espresso', name: 'Espresso', basePrice: 180 },
  { id: 'cappuccino', name: 'Cappuccino', basePrice: 320 },
  { id: 'latte', name: 'Café latte', basePrice: 350 },
  { id: 'mocha', name: 'Mocha', basePrice: 390 },
  { id: 'the', name: 'Thé vert', basePrice: 250 },
];

export function findDrink(id: string): Drink | undefined {
  return CATALOG.find((d) => d.id === id);
}
