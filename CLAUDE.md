# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commandes

- Tests : `npm test` (runner natif `node --test`, sur `test/*.test.ts`)
- Un seul fichier de test : `node --test test/cart.test.ts` ; un seul test : `node --test --test-name-pattern="fusionnent" test/cart.test.ts`
- Types : `npm run typecheck` (`tsc`)
- CLI : `npm start -- espresso:M:2 latte:L` (format `boisson:taille:quantité`, tailles S/M/L)

Node >= 22.18 : le TypeScript s'exécute nativement, sans étape de build ni dépendance d'exécution. `typescript` et `@types/node` ne servent qu'à l'éditeur et au typecheck.

## Architecture

Petit projet en couches, où les données vont du catalogue vers l'affichage :

- `src/catalog.ts` : `CATALOG`, `SIZE_EXTRA` (supplément par taille) et `findDrink`. Source unique des prix.
- `src/cart.ts` : classe `Cart` (lignes fusionnées par couple boisson+taille, `linePrice`, `total`). Elle valide l'identifiant de boisson à l'ajout.
- `src/format.ts` : `formatPrice` et `formatTicket`, qui s'appuient sur `Cart` et le catalogue.
- `src/cli.ts` : parse les arguments et affiche le ticket.

## Conventions (voir `CONTRIBUTING.md`)

- Montants toujours en centimes (entiers), jamais en euros décimaux.
- Tout nouveau comportement est livré avec ses tests (`node:test`, dossier `test/`).
- Aucune dépendance npm sans accord de l'équipe.
- Messages d'erreur en français.
- Les imports internes gardent l'extension `.ts` (requis par l'exécution native).

## Défauts connus (à retirer une fois corrigés)

- Une taille inconnue (`espresso:XL`) n'est pas validée : le total devient `NaN`.
- `formatPrice` affiche mal les montants négatifs (`-4,-60 €` au lieu de `-3,60 €`).
- La CLI plante avec une trace d'appels sur une quantité invalide (`espresso:M:0`) et sort avec le code 0 sur une taille inconnue.
