#!/usr/bin/env node
// Ligne d'état : modèle, remplissage du contexte, coût estimé.
// Claude Code envoie l'état de la session en JSON sur l'entrée standard.
let raw = '';
process.stdin.on('data', (c) => (raw += c));
process.stdin.on('end', () => {
  let s = {};
  try { s = JSON.parse(raw); } catch {}
  const model = s.model?.display_name ?? '?';
  const cw = s.context_window ?? {};
  const pct = Math.round(cw.used_percentage ?? 0);
  const used = (cw.total_input_tokens ?? 0);
  const size = cw.context_window_size ?? 0;
  const bar = '█'.repeat(Math.round(pct / 10)).padEnd(10, '░');
  const k = (n) => (n >= 1000 ? `${Math.round(n / 1000)}k` : `${n}`);
  const cost = s.cost?.total_cost_usd;
  process.stdout.write(`[${model}] contexte ${bar} ${pct}% (${k(used)}/${k(size)})${cost != null ? ` · ${cost.toFixed(3)} $` : ''}`);
});
