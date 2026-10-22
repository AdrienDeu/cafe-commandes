# cafe-commandes

Prise de commandes d'un coffee shop, en TypeScript, sans dépendance d'exécution.

## Prérequis
Node.js 22.18 ou plus récent (exécution native du TypeScript), puis `npm install`
pour les outils de développement (types de Node et TypeScript, utilisés par l'éditeur).

## Commandes
- Installer les outils de développement : `npm install`
- Lancer les tests : `npm test`
- Vérifier les types : `npm run typecheck`
- Éditer un ticket : `npm start -- espresso:M:2 latte:L`
  (format `boisson:taille:quantité`, tailles S, M, L)

## Organisation
- `src/catalog.ts` : boissons et suppléments de taille
- `src/cart.ts` : panier et calcul du total (en centimes)
- `src/format.ts` : affichage des prix et du ticket
- `src/cli.ts` : point d'entrée en ligne de commande
