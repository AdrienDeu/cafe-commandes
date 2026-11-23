#!/usr/bin/env node
// Serveur MCP minimal, sans dépendance : il parle JSON-RPC 2.0 sur stdin/stdout,
// un message JSON par ligne. Il expose deux outils qui lisent le catalogue du projet.
// Chaque message échangé est copié dans .claude/mcp-trace.log pour l'observer.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { pathToFileURL } from 'node:url';

const dir = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const { CATALOG, SIZE_EXTRA } = await import(pathToFileURL(path.join(dir, 'src', 'catalog.ts')).href);
const trace = path.join(dir, '.claude', 'mcp-trace.log');
const short = (o, n = 110) => { const s = JSON.stringify(o) ?? ''; return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const log = (sens, msg) => {
  let what;
  if (msg.method) what = `${msg.id === undefined ? 'notification' : `requête #${msg.id}`} ${msg.method} ${msg.params ? short(msg.params.arguments ?? msg.params.name ?? msg.params.protocolVersion ?? '', 70) : ''}`;
  else if (msg.error) what = `réponse #${msg.id} ERREUR ${msg.error.message}`;
  else what = `réponse #${msg.id} ${short(msg.result?.tools ? msg.result.tools.map((t) => t.name) : msg.result?.content?.[0]?.text ?? msg.result?.serverInfo ?? msg.result)}`;
  try { fs.mkdirSync(path.dirname(trace), { recursive: true }); fs.appendFileSync(trace, `${new Date().toTimeString().slice(0, 8)} ${sens}  ${what}\n`); } catch {}
};
const send = (msg) => { log('serveur → Claude Code', msg); process.stdout.write(JSON.stringify(msg) + '\n'); };

const TOOLS = [
  {
    name: 'lister_boissons',
    description: 'Liste les boissons du catalogue de cafe-commandes avec leur prix de base (taille S), en centimes.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'prix',
    description: 'Calcule le prix en centimes d’une boisson du catalogue pour une taille et une quantité.',
    inputSchema: {
      type: 'object',
      properties: {
        boisson: { type: 'string', description: 'Identifiant de la boisson, par exemple latte' },
        taille: { type: 'string', enum: ['S', 'M', 'L'] },
        quantite: { type: 'integer', minimum: 1, default: 1 },
      },
      required: ['boisson', 'taille'],
      additionalProperties: false,
    },
  },
];

function call(name, args = {}) {
  if (name === 'lister_boissons') return CATALOG.map((d) => `${d.id} : ${d.name}, ${d.basePrice} centimes`).join('\n');
  if (name === 'prix') {
    const d = CATALOG.find((x) => x.id === args.boisson);
    if (!d) throw new Error(`Boisson inconnue : ${args.boisson}`);
    if (!(args.taille in SIZE_EXTRA)) throw new Error(`Taille inconnue : ${args.taille}`);
    const q = args.quantite ?? 1;
    const unit = d.basePrice + SIZE_EXTRA[args.taille];
    return `${q} x ${d.name} (${args.taille}) = ${unit * q} centimes (${unit} l’unité)`;
  }
  throw new Error(`Outil inconnu : ${name}`);
}

readline.createInterface({ input: process.stdin }).on('line', (line) => {
  let msg;
  try { msg = JSON.parse(line); } catch { return; }
  log('Claude Code → serveur', msg);
  const { id, method, params } = msg;
  if (id === undefined) return; // notification (ex. notifications/initialized) : pas de réponse
  if (method === 'initialize') {
    return send({ jsonrpc: '2.0', id, result: {
      protocolVersion: params?.protocolVersion ?? '2025-06-18',
      capabilities: { tools: {} },
      serverInfo: { name: 'cafe', version: '1.0.0' },
      instructions: 'Outils de lecture du catalogue de cafe-commandes (prix en centimes).',
    } });
  }
  if (method === 'tools/list') return send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
  if (method === 'tools/call') {
    try { return send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: call(params.name, params.arguments) }] } }); }
    catch (err) { return send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: err.message }], isError: true } }); }
  }
  if (method === 'ping') return send({ jsonrpc: '2.0', id, result: {} });
  send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Méthode non prise en charge : ${method}` } });
});
