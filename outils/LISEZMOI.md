# Outils du TP « Architecture de Claude Code »

Scripts Node.js sans dépendance (Node 22.18 ou plus récent). Ils observent Claude Code ; aucun ne modifie le code du projet.

| Fichier | Rôle | Utilisé en |
| --- | --- | --- |
| `flux.mjs` | Affiche tour par tour le flux `claude -p --output-format stream-json --verbose` | A |
| `viz-session.mjs` | Lit le transcript d’une session et produit une page HTML dans `.claude/radiographies/` ; `--ouvrir` l’affiche dans le navigateur | B, E, G |
| `statusline.mjs` | Ligne d'état : modèle, remplissage du contexte, coût estimé | C |
| `journal-hook.mjs` | Hook : ajoute chaque événement à `.claude/journal.log` | D, E |
| `garde-config.mjs` | Hook `PreToolUse` : refuse toute modification de `.claude/settings*.json` par l'agent | D |
| `exemple-hooks.json` | Bloc `hooks` à recopier dans `.claude/settings.json` | D |
| `mcp-cafe.mjs` | Serveur MCP minimal (JSON-RPC sur stdio) : outils `lister_boissons` et `prix` ; trace dans `.claude/mcp-trace.log` | F |

Le format des transcripts (`~/.claude/projects/…/*.jsonl`) est interne à Claude Code et peut changer d'une version à l'autre : `viz-session.mjs` ignore ce qu'il ne reconnaît pas.
