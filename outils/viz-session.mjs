#!/usr/bin/env node
// Radiographie d'une session Claude Code : lit le transcript JSONL d'une session
// (~/.claude/projects/<projet>/<session>.jsonl) et produit une page HTML autonome.
//
// Usage : node outils/viz-session.mjs [début-de-l-identifiant-de-session] [--ouvrir]
// Sans identifiant : la session la plus récente lancée dans le dossier courant.
// --ouvrir : ouvre la page dans le navigateur par défaut.
//
// Le format du transcript est interne à Claude Code et peut changer d'une version
// à l'autre : le script ignore ce qu'il ne reconnaît pas.

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';

const ROOT = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');
const args = process.argv.slice(2);
const OPEN = args.includes('--ouvrir');
const want = args.find((a) => !a.startsWith('--')) || '';
const cwd = process.cwd();

// ---------- trouver la session ----------
function readJsonl(file) {
  const out = [];
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line)); } catch { /* ligne partielle : ignorée */ }
  }
  return out;
}
function sessionCwd(file) {
  const fd = fs.openSync(file, 'r');
  const buf = Buffer.alloc(200000);
  const n = fs.readSync(fd, buf, 0, buf.length, 0);
  fs.closeSync(fd);
  const m = buf.toString('utf8', 0, n).match(/"cwd":"((?:[^"\\]|\\.)*)"/);
  return m ? JSON.parse(`"${m[1]}"`) : null;
}
const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
let candidates = [];
if (fs.existsSync(ROOT)) {
  for (const d of fs.readdirSync(ROOT)) {
    const dir = path.join(ROOT, d);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const f of fs.readdirSync(dir)) {
      if (!/^[0-9a-f-]{36}\.jsonl$/.test(f)) continue;
      if (want && !f.startsWith(want)) continue;
      const file = path.join(dir, f);
      candidates.push({ file, mtime: fs.statSync(file).mtimeMs });
    }
  }
}
if (!want) candidates = candidates.filter((c) => { const w = sessionCwd(c.file); return w && same(w, cwd); });
candidates.sort((a, b) => b.mtime - a.mtime);
if (!candidates.length) {
  console.error(`Aucune session trouvée${want ? ` commençant par ${want}` : ` pour le dossier ${cwd}`} dans ${ROOT}.`);
  process.exit(1);
}
const FILE = candidates[0].file;
const rows = readJsonl(FILE);
const SID = path.basename(FILE, '.jsonl');

// ---------- utilitaires ----------
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const tok = (chars) => Math.round(chars / 4);
const k = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)} k` : String(n));
const short = (s, n = 90) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const textOf = (content) => typeof content === 'string' ? content
  : Array.isArray(content) ? content.map((c) => c.type === 'text' ? c.text : c.type === 'tool_result' ? textOf(c.content) : '').join('\n') : '';
function toolSummary(name, input = {}) {
  if (input.file_path) return path.relative(cwd, input.file_path) || input.file_path;
  if (input.command) return input.command;
  if (input.pattern) return input.pattern;
  if (input.skill) return `${input.skill} ${input.args || ''}`;
  if (input.subagent_type || input.description) return `${input.subagent_type || 'agent'} : ${input.description || ''}`;
  if (input.query) return input.query;
  if (input.url) return input.url;
  const s = JSON.stringify(input);
  return s === '{}' ? '' : s;
}
function decisionLabel(d) {
  if (!d) return '';
  const ok = ['accept', 'allow'].includes(d.decision);
  const verdict = ok ? 'autorisé' : 'refusé';
  let by;
  if (d.source === 'user_temporary') by = 'par vous, pour cette fois';
  else if (d.source === 'user_permanent') by = 'par vous, règle enregistrée';
  else if (d.source === 'user_reject' || d.source === 'user') by = 'par vous';
  else if (d.source === 'hook' || d.reasonType === 'hook') by = 'par un hook';
  else if (d.source === 'classifier' || d.reasonType === 'classifier') by = 'par le classifieur';
  else if (d.reasonType === 'mode') by = 'par le mode de permission';
  else if (d.reasonType === 'rule' || d.reasonType === 'subcommandResults') by = 'par les règles de permission';
  else by = 'd’office';
  return `${verdict} ${by}`;
}

// ---------- extraction ----------
const info = { title: '', version: '', model: '', cost: null, start: null, end: null };
const attachments = [];
let firstMsgChars = 0; // ajouts et message envoyés avec la première requête
let shape = null;
const calls = []; // appels au modèle : { id, usage, model }
const callIndex = new Map();
const events = [];
const toolNames = new Map(); // tool_use_id -> nom

for (const r of rows) {
  if (r.timestamp) { info.start ??= r.timestamp; info.end = r.timestamp; }
  if (r.version) info.version = r.version;
  if (r.type === 'ai-title') info.title = r.aiTitle;
  if (r.type === 'cost-state') info.cost = r;
  if (r.type === 'api-request-shape' && !shape) shape = r.shape;
  if (r.isSidechain) continue;
  if (r.type === 'attachment' && r.attachment) {
    attachments.push(r.attachment);
    if (!calls.length && r.attachment.type !== 'prompt_snapshot') firstMsgChars += JSON.stringify(r.attachment).length;
  }
  if (r.type === 'assistant' && r.message) {
    const m = r.message;
    if (m.model && m.model !== '<synthetic>') info.model = m.model;
    if (m.id && m.usage && !callIndex.has(m.id)) {
      const u = m.usage;
      const call = { n: calls.length + 1, id: m.id, input: u.input_tokens || 0, cacheRead: u.cache_read_input_tokens || 0, cacheWrite: u.cache_creation_input_tokens || 0, output: u.output_tokens || 0 };
      call.context = call.input + call.cacheRead + call.cacheWrite;
      callIndex.set(m.id, call); calls.push(call);
      events.push({ kind: 'call', call });
    }
    for (const b of m.content || []) {
      if (b.type === 'text' && b.text.trim()) events.push({ kind: 'text', text: b.text });
      else if (b.type === 'thinking') events.push({ kind: 'thinking', len: (b.thinking || '').length });
      else if (b.type === 'tool_use') { toolNames.set(b.id, b.name); events.push({ kind: 'tool_use', name: b.name, input: b.input, id: b.id }); }
    }
  }
  if (r.type === 'user' && r.message) {
    const c = r.message.content;
    const results = Array.isArray(c) ? c.filter((x) => x.type === 'tool_result') : [];
    if (results.length) {
      for (const x of results) events.push({ kind: 'result', name: toolNames.get(x.tool_use_id) || '?', size: textOf(x.content).length, error: !!x.is_error, decision: r.permissionDecision, text: textOf(x.content) });
      continue;
    }
    const t = textOf(c);
    if (r.isMeta || !t.trim()) continue;
    let m;
    if ((m = t.match(/<command-name>([^<]*)<\/command-name>/))) events.push({ kind: 'command', text: m[1] });
    else if ((m = t.match(/<bash-input>([\s\S]*?)<\/bash-input>/))) events.push({ kind: 'shell', text: m[1] });
    else if (/<bash-stdout>|<local-command-stdout>/.test(t)) continue;
    else if (/^<task-notification>/.test(t)) events.push({ kind: 'notif', text: 'Fin d’une tâche en arrière-plan (sous-agent)' });
    else if (!t.startsWith('<')) events.push({ kind: 'prompt', text: t });
    if (!calls.length) firstMsgChars += t.length;
  }
}

// sous-agents
const subDir = path.join(path.dirname(FILE), SID, 'subagents');
const subagents = [];
if (fs.existsSync(subDir)) {
  for (const f of fs.readdirSync(subDir).filter((f) => /^agent-.*\.jsonl$/.test(f))) {
    const base = f.replace(/\.jsonl$/, '');
    let meta = {};
    try { meta = JSON.parse(fs.readFileSync(path.join(subDir, base + '.meta.json'), 'utf8')); } catch {}
    const srows = readJsonl(path.join(subDir, f));
    const tools = {}; let maxCtx = 0; let ncalls = 0; const seen = new Set();
    for (const r of srows) {
      if (r.type !== 'assistant' || !r.message) continue;
      const u = r.message.usage;
      if (u && !seen.has(r.message.id)) { seen.add(r.message.id); ncalls++; maxCtx = Math.max(maxCtx, (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0)); }
      for (const b of r.message.content || []) if (b.type === 'tool_use') tools[b.name] = (tools[b.name] || 0) + 1;
    }
    subagents.push({ type: meta.agentType || '?', name: meta.name || meta.description || '', model: meta.model || '', ncalls, maxCtx, tools });
  }
}

// ---------- anatomie de la requête ----------
const sysChars = shape ? (shape.system || []).reduce((a, s) => a + (s.text || '').length, 0) : 0;
const toolDefs = shape ? (shape.tools || []).map((t) => ({ name: t.name, chars: JSON.stringify(t).length })) : [];
const toolChars = toolDefs.reduce((a, t) => a + t.chars, 0);
const ATT_LABEL = {
  instructions: 'Fichiers d’instructions (CLAUDE.md, règles)',
  skill_listing: 'Liste des skills (noms et descriptions)',
  agent_listing_delta: 'Liste des sous-agents disponibles',
  deferred_tools_delta: 'Outils différés (noms seulement)',
  deferred_tools_record: 'Définition d’un outil différé chargé',
  environment: 'Environnement (dossier, OS, shell)',
  session_context: 'État Git au démarrage',
  date: 'Date du jour',
  model: 'Identité du modèle',
  plan_mode: 'Consignes du mode Plan',
  plan_mode_exit: 'Sortie du mode Plan',
  mcp_instructions_delta: 'Instructions des serveurs MCP',
  memory: 'Mémoire automatique',
  output_style: 'Style de sortie',
  hook_additional_context: 'Contexte ajouté par un hook',
  prompt_snapshot: '(copie du prompt système, pour Claude Code)',
};
const attSummary = new Map();
for (const a of attachments) {
  if (a.type === 'prompt_snapshot') continue; // copie gardée par Claude Code, non envoyée au modèle
  const key = a.type || '?';
  const size = JSON.stringify(a).length;
  const e = attSummary.get(key) || { n: 0, chars: 0 };
  e.n++; e.chars += size; attSummary.set(key, e);
}
const instr = attachments.filter((a) => a.type === 'instructions').flatMap((a) => a.files || []).map((f) => `${f.type || ''} ${path.relative(cwd, f.path || '') || f.path}`);

// ---------- rendu ----------
const firstCtx = calls[0]?.context || 0;
// 4 caractères ≈ 1 jeton est une estimation ; on la ramène au total réel mesuré par l'API pour la première requête.
const estFirst = tok(sysChars) + tok(toolChars) + tok(firstMsgChars);
const ratio = firstCtx && estFirst ? firstCtx / estFirst : 1;
const jt = (chars) => Math.round(tok(chars) * ratio);
const msgTok = jt(firstMsgChars);
const maxCtx = Math.max(1, ...calls.map((c) => c.context));
const totalOut = calls.reduce((a, c) => a + c.output, 0);

function stacked(parts, total) {
  return `<div class="stack">${parts.filter((p) => p.v > 0).map((p) => `<span class="seg ${p.c}" style="flex:${p.v}" title="${esc(p.l)} : ${k(p.v)} jetons"></span>`).join('')}</div>
  <div class="legend">${parts.map((p) => `<span><i class="${p.c}"></i>${esc(p.l)} <b>${k(p.v)}</b></span>`).join('')}</div>`;
}

function chart() {
  if (!calls.length) return '<p>Aucun appel au modèle dans cette session.</p>';
  const W = 900, H = 220, pad = 34, bw = Math.max(4, Math.min(40, (W - pad - 10) / calls.length - 4));
  let bars = '';
  calls.forEach((c, i) => {
    const x = pad + 6 + i * (bw + 4);
    let y = H - 20;
    for (const [v, cls] of [[c.cacheRead, 'cr'], [c.cacheWrite, 'cw'], [c.input, 'in']]) {
      const h = (v / maxCtx) * (H - 40);
      if (h > 0) { y -= h; bars += `<rect class="${cls}" x="${x}" y="${y.toFixed(1)}" width="${bw}" height="${h.toFixed(1)}"><title>Appel ${c.n} : ${k(c.context)} jetons en entrée (${k(c.cacheRead)} lus en cache), ${k(c.output)} en sortie</title></rect>`; }
    }
    if (calls.length <= 30) bars += `<text x="${x + bw / 2}" y="${H - 6}" class="ax">${c.n}</text>`;
  });
  const ticks = [0, 0.5, 1].map((f) => `<text x="${pad - 4}" y="${(H - 20 - f * (H - 40) + 4).toFixed(1)}" class="ay">${k(Math.round(f * maxCtx))}</text><line x1="${pad}" x2="${W}" y1="${(H - 20 - f * (H - 40)).toFixed(1)}" y2="${(H - 20 - f * (H - 40)).toFixed(1)}" class="grid"/>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" class="chart">${ticks}${bars}</svg>
  <div class="legend"><span><i class="cr"></i>Lu en cache</span><span><i class="cw"></i>Écrit en cache</span><span><i class="in"></i>Nouveau, hors cache</span></div>`;
}

// diagramme de séquence : colonnes Vous | Claude Code | Modèle | Outils
const LANES = ['Vous', 'Claude Code', 'Modèle', 'Outils'];
function arrow(from, to, label, cls = '') {
  const a = Math.min(from, to), b = Math.max(from, to);
  const dir = to > from ? 'r' : 'l';
  return `<div class="row"><div class="arrow ${dir} ${cls}" style="grid-column:${a + 1} / ${b + 2}"><span>${label}</span></div></div>`;
}
function note(lane, label, cls = '') {
  return `<div class="row"><div class="note ${cls}" style="grid-column:${lane + 1} / ${lane + 2}">${label}</div></div>`;
}
let seq = '';
let pendingReq = 0;
for (const e of events) {
  switch (e.kind) {
    case 'prompt': seq += arrow(0, 1, `<b>Message</b> : ${esc(short(e.text, 110))}`, 'user'); break;
    case 'command': seq += note(1, `Commande <code>${esc(e.text)}</code>`, 'cmd'); break;
    case 'shell': seq += arrow(0, 3, `<b>!</b> <code>${esc(short(e.text, 80))}</code> (lancé par vous)`, 'user'); break;
    case 'notif': seq += note(1, esc(e.text), 'cmd'); break;
    case 'call': seq += arrow(1, 2, `Requête n° ${e.call.n} : <b>${k(e.call.context)}</b> jetons de contexte`, 'req'); break;
    case 'thinking': seq += note(2, `Réflexion${e.len ? ` (${k(e.len)} car.)` : ''}`, 'think'); break;
    case 'text': seq += arrow(2, 0, esc(short(e.text, 140)), 'answer'); break;
    case 'tool_use':
      seq += arrow(2, 1, `<b>tool_use</b> <code>${esc(e.name)}</code> ${esc(short(toolSummary(e.name, e.input), 70))}`, 'tooluse');
      break;
    case 'result': {
      const d = decisionLabel(e.decision);
      const denied = /refus/.test(d) || e.error;
      if (!denied) seq += arrow(1, 3, `exécute <code>${esc(e.name)}</code>${d ? ` · ${esc(d)}` : ''}`, 'exec');
      seq += arrow(denied ? 1 : 3, 1, `${denied ? '<b>refus / erreur</b> · ' : ''}résultat : ${k(e.size)} car.${denied ? ` · ${esc(short(e.text, 80))}` : ''}`, denied ? 'deny' : 'res');
      seq += arrow(1, 2, `<b>tool_result</b> renvoyé au modèle`, 'tr');
      break;
    }
  }
}

const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Session ${esc(SID.slice(0, 8))} – radiographie</title>
<style>
:root{--bg:#fafaf7;--fg:#1d2733;--mut:#667;--card:#fff;--line:#dde2e8;--cr:#9fb3c8;--cw:#e0a458;--in:#2e75b6;--sys:#6a1b9a;--tools:#0b6e79;--msg:#2e75b6;--user:#2e7d32;--deny:#c62828}
@media (prefers-color-scheme:dark){:root{--bg:#14181d;--fg:#e6e9ee;--mut:#9aa4b0;--card:#1c2128;--line:#2c333c;--cr:#4b5d72}}
body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.45 system-ui,-apple-system,Segoe UI,sans-serif}
main{max-width:1100px;margin:0 auto;padding:20px 16px 60px}
h1{font-size:22px;margin:0 0 4px}h2{font-size:17px;margin:28px 0 8px;border-bottom:1px solid var(--line);padding-bottom:4px}
.mut{color:var(--mut)}code{font:12px ui-monospace,Menlo,Consolas,monospace}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:14px 0}
.card{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:10px 12px}.card b{display:block;font-size:20px}
.stack{display:flex;height:26px;border-radius:6px;overflow:hidden;border:1px solid var(--line)}.seg{display:block}
.legend{display:flex;flex-wrap:wrap;gap:14px;margin:6px 0 10px;color:var(--mut);font-size:13px}.legend i{display:inline-block;width:11px;height:11px;border-radius:2px;margin-right:5px;vertical-align:-1px}
.sys{background:var(--sys)}.tools{background:var(--tools)}.msg{background:var(--msg)}.cr{background:var(--cr);fill:var(--cr)}.cw{background:var(--cw);fill:var(--cw)}.in{background:var(--in);fill:var(--in)}
.chart{width:100%;height:auto;background:var(--card);border:1px solid var(--line);border-radius:8px}.ax,.ay{font-size:10px;fill:var(--mut)}.ax{text-anchor:middle}.ay{text-anchor:end}.grid{stroke:var(--line)}
table{border-collapse:collapse;width:100%;font-size:13px}td,th{border-bottom:1px solid var(--line);padding:4px 6px;text-align:left}td.n{text-align:right;font-variant-numeric:tabular-nums}
.bar{height:8px;background:var(--tools);border-radius:4px}
.lanes,.row{display:grid;grid-template-columns:repeat(4,1fr);gap:0 8px}
.lanes{position:sticky;top:0;background:var(--bg);padding:6px 0;z-index:2;font-weight:600;text-align:center;border-bottom:2px solid var(--line)}
.seq{position:relative;background:repeating-linear-gradient(90deg,transparent 0,transparent calc(12.5% - 1px),var(--line) calc(12.5% - 1px),var(--line) 12.5%,transparent 12.5%,transparent 25%)}
.row{margin:3px 0}.arrow{position:relative;border-bottom:2px solid currentColor;padding:2px 10px 3px;font-size:12.5px;color:var(--mut);margin:0 calc(12.5% - 4px)}
.arrow span{color:var(--fg)}.arrow.r::after,.arrow.l::after{content:"";position:absolute;bottom:-6px;border:5px solid transparent}
.arrow.r::after{right:-6px;border-left-color:currentColor}.arrow.l::after{left:-6px;border-right-color:currentColor}
.arrow.user{color:var(--user)}.arrow.req{color:var(--sys)}.arrow.tooluse{color:var(--tools)}.arrow.exec,.arrow.res{color:#8a6d3b}.arrow.tr{color:var(--tools);opacity:.75}.arrow.answer{color:var(--in)}.arrow.deny{color:var(--deny)}
.note{background:var(--card);border:1px dashed var(--line);border-radius:6px;padding:2px 8px;font-size:12px;text-align:center;color:var(--mut)}
.chips span{display:inline-block;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:1px 8px;margin:2px;font-size:12px}
</style></head><body><main>
<h1>Radiographie de la session ${esc(SID.slice(0, 8))}</h1>
<div class="mut">${esc(info.title || '')} · Claude Code ${esc(info.version)} · modèle <code>${esc(info.model || '?')}</code> · ${esc(info.start || '')}<br>Fichier : <code>${esc(FILE)}</code></div>
<div class="cards">
<div class="card"><b>${calls.length}</b>appels au modèle</div>
<div class="card"><b>${events.filter((e) => e.kind === 'tool_use').length}</b>appels d’outils</div>
<div class="card"><b>${k(maxCtx)}</b>jetons de contexte au plus haut</div>
<div class="card"><b>${k(totalOut)}</b>jetons produits par le modèle</div>
<div class="card"><b>${subagents.length}</b>sous-agents</div>
${info.cost?.totalCostUSD != null ? `<div class="card"><b>${info.cost.totalCostUSD.toFixed(3)} $</b>coût estimé</div>` : ''}
</div>

<h2>1. Ce que reçoit le modèle à la première requête</h2>
<p class="mut">Le modèle ne garde rien entre deux requêtes : Claude Code lui renvoie à chaque fois le prompt système, la définition des outils et toute la conversation. Le total est celui mesuré par l’API ; sa répartition est estimée d’après la taille de chaque partie.</p>
${shape ? stacked([{ v: jt(sysChars), c: 'sys', l: 'Prompt système' }, { v: jt(toolChars), c: 'tools', l: `Définitions de ${toolDefs.length} outils` }, { v: msgTok, c: 'msg', l: 'Messages (CLAUDE.md, rappels, votre message…)' }], firstCtx) : '<p class="mut">Forme de la requête absente du transcript.</p>'}
${toolDefs.length ? `<table><tr><th>Outil chargé d’emblée</th><th class="n">≈ jetons</th><th style="width:45%"></th></tr>${toolDefs.sort((a, b) => b.chars - a.chars).map((t) => `<tr><td><code>${esc(t.name)}</code></td><td class="n">${k(jt(t.chars))}</td><td><div class="bar" style="width:${(100 * t.chars / toolDefs[0].chars).toFixed(1)}%"></div></td></tr>`).join('')}</table>` : ''}

<h2>2. Ce que Claude Code ajoute de lui-même à la conversation</h2>
<p class="mut">Des « pièces jointes » insérées comme rappels système, invisibles dans le terminal.</p>
<table><tr><th>Ajout</th><th>Type interne</th><th class="n">Nombre</th><th class="n">≈ jetons</th></tr>
${[...attSummary].map(([t, e]) => `<tr><td>${esc(ATT_LABEL[t] || t)}</td><td><code>${esc(t)}</code></td><td class="n">${e.n}</td><td class="n">${k(jt(e.chars))}</td></tr>`).join('')}</table>
${instr.length ? `<p>Instructions chargées : ${instr.map((i) => `<code>${esc(i)}</code>`).join(', ')}</p>` : ''}

<h2>3. Le contexte, requête après requête</h2>
<p class="mut">Chaque barre est un appel au modèle : la hauteur est la taille de tout ce qui lui est envoyé. La partie claire est relue depuis le cache de prompt, donc moins chère et plus rapide.</p>
${chart()}

<h2>4. La boucle agentique</h2>
<p class="mut">Lecture de haut en bas. Le modèle ne fait que demander des outils (<code>tool_use</code>) ; c’est Claude Code qui vérifie les permissions, exécute et renvoie le résultat (<code>tool_result</code>).</p>
<div class="lanes">${LANES.map((l) => `<div>${l}</div>`).join('')}</div>
<div class="seq">${seq}</div>

${subagents.length ? `<h2>5. Sous-agents</h2><p class="mut">Chaque sous-agent travaille dans sa propre fenêtre de contexte ; seul son résumé revient dans la conversation principale.</p>
<table><tr><th>Type</th><th>Nom</th><th>Modèle</th><th class="n">Appels</th><th class="n">Contexte max</th><th>Outils utilisés</th></tr>
${subagents.map((s) => `<tr><td><code>${esc(s.type)}</code></td><td>${esc(s.name)}</td><td><code>${esc(s.model)}</code></td><td class="n">${s.ncalls}</td><td class="n">${k(s.maxCtx)}</td><td class="chips">${Object.entries(s.tools).map(([n, c]) => `<span>${esc(n)} × ${c}</span>`).join('')}</td></tr>`).join('')}</table>` : ''}
<p class="mut" style="margin-top:30px">Généré par outils/viz-session.mjs à partir du transcript local. Le format du transcript est interne à Claude Code et peut évoluer.</p>
</main></body></html>`;

const outDir = path.join(cwd, '.claude', 'radiographies');
fs.mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, `session-${SID.slice(0, 8)}.html`);
fs.writeFileSync(out, html);
console.log(`Session ${SID}`);
console.log(`${calls.length} appels au modèle, ${events.filter((e) => e.kind === 'tool_use').length} appels d’outils, ${subagents.length} sous-agent(s).`);
console.log(`Page écrite : ${out}`);
if (OPEN) {
  const [cmd, cargs] = process.platform === 'darwin' ? ['open', [out]]
    : process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', out]]
    : ['xdg-open', [out]];
  try { const c = spawn(cmd, cargs, { stdio: 'ignore', detached: true }); c.on('error', () => console.log('Ouvrez la page à la main.')); c.unref(); } catch { console.log('Ouvrez la page à la main.'); }
}
