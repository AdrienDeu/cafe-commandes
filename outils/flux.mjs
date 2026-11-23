#!/usr/bin/env node
// Lit le flux d'événements de `claude -p --output-format stream-json --verbose`
// sur l'entrée standard et l'affiche tour par tour.
// Usage : claude -p --output-format stream-json --verbose "…" | node outils/flux.mjs
import readline from 'node:readline';

const short = (s, n = 100) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const names = new Map();
const wrap = (label, list) => {
  const lines = []; let cur = '';
  for (const x of list) { if ((cur + x).length > 78) { lines.push(cur.trimEnd()); cur = ''; } cur += x + ', '; }
  if (cur) lines.push(cur.replace(/, $/, ''));
  lines.forEach((l, i) => console.log(`│ ${i ? ' '.repeat(label.length) : label}${l}`));
};
let call = 0;
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
  let e;
  try { e = JSON.parse(line); } catch { return; }
  if (e.type === 'system' && e.subtype === 'init') {
    console.log('┌─ DÉMARRAGE (system/init)');
    console.log(`│ modèle       : ${e.model}`);
    console.log(`│ mode         : ${e.permissionMode}`);
    wrap(`outils (${(e.tools || []).length})  : `, e.tools || []);
    console.log(`│ serveurs MCP : ${(e.mcp_servers || []).map((s) => `${s.name} (${s.status})`).join(', ') || 'aucun'}`);
    if (e.agents) wrap('sous-agents  : ', e.agents);
    if (e.skills) wrap(`skills (${e.skills.length})  : `, e.skills);
    console.log('└─');
    return;
  }
  if (e.type === 'assistant') {
    const blocks = e.message?.content || [];
    if (e.message?.id && e.message.id !== names.get('last')) { names.set('last', e.message.id); call++; console.log(`\n── Réponse n° ${call} du modèle`); }
    for (const b of blocks) {
      if (b.type === 'text' && b.text.trim()) console.log(`   💬 ${short(b.text, 160)}`);
      if (b.type === 'thinking') console.log('   💭 (réflexion)');
      if (b.type === 'tool_use') {
        names.set(b.id, b.name);
        const i = b.input || {};
        console.log(`   🔧 tool_use ${b.name} ${short(i.command ?? i.file_path ?? i.pattern ?? i.skill ?? i.description ?? JSON.stringify(i), 90)}`);
      }
    }
    return;
  }
  if (e.type === 'user') {
    for (const b of e.message?.content || []) {
      if (b.type !== 'tool_result') continue;
      const txt = typeof b.content === 'string' ? b.content : (b.content || []).map((c) => c.text || '').join('');
      console.log(`   ↩  tool_result ${names.get(b.tool_use_id) || ''} ${b.is_error ? '(ERREUR) ' : ''}${txt.length} car. : ${short(txt, 45)}`);
    }
    return;
  }
  if (e.type === 'result') {
    const u = e.usage || {};
    console.log('\n┌─ FIN (result)');
    console.log(`│ tours        : ${e.num_turns}`);
    console.log(`│ durée        : ${(e.duration_ms / 1000).toFixed(1)} s (dont API ${(e.duration_api_ms / 1000).toFixed(1)} s)`);
    console.log(`│ jetons       : ${u.input_tokens ?? 0} en entrée, ${u.cache_read_input_tokens ?? 0} lus en cache, ${u.output_tokens ?? 0} en sortie`);
    if (e.total_cost_usd != null) console.log(`│ coût estimé  : ${e.total_cost_usd.toFixed(4)} $`);
    if (e.permission_denials?.length) console.log(`│ refus        : ${e.permission_denials.map((d) => d.tool_name).join(', ')}`);
    console.log('└─');
  }
});
