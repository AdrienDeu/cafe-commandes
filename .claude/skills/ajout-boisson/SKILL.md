---
name: ajout-boisson
description: Ajoute une boisson au catalogue de cafe-commandes avec son test, puis vérifie. À utiliser quand on demande d'ajouter, de créer ou de référencer une nouvelle boisson.
argument-hint: "[id] [nom] [prix S en centimes]"
---
# Ajouter une boisson au catalogue

Boisson demandée : $ARGUMENTS

1. S'il manque l'identifiant, le nom ou le prix, demande-les avant de modifier quoi que ce soit.
2. Ajoute l'entrée à la fin de `CATALOG` dans `src/catalog.ts` :
   - `id` en minuscules, sans accent ni espace ;
   - `basePrice` en centimes pour la taille S (un entier).
3. Ajoute dans `test/cart.test.ts` un test qui vérifie le total en taille S
   et en taille L (taille L = prix S + 100 centimes).
4. Lance `npm test` puis `npm run typecheck`, et montre la fin de chaque sortie.
5. Ne modifie ni `SIZE_EXTRA` ni les boissons existantes.
