#!/usr/bin/env node
// Hook « journal » : reçoit l'événement de Claude Code sur l'entrée standard (JSON)
// et ajoute une ligne lisible à .claude/journal.log. Ne bloque jamais rien (code 0).
import fs from 'node:fs';
import path from 'node:path';

let raw = '';
process.stdin.on('data', (c) => (raw += c));
process.stdin.on('end', () => {
  let e = {};
  try { e = JSON.parse(raw); } catch { process.exit(0); }
  const dir = process.env.CLAUDE_PROJECT_DIR || e.cwd || process.cwd();
  const short = (s, n = 70) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const rel = (p) => (p ? path.relative(dir, p) || p : '');
  const i = e.tool_input || {};
  const what = i.file_path ? rel(i.file_path) : i.command ?? i.skill ?? i.description ?? i.query ?? i.pattern ?? '';
  let detail = '';
  switch (e.hook_event_name) {
    case 'SessionStart': detail = `source=${e.source}`; break;
    case 'UserPromptSubmit': detail = `« ${short(e.prompt)} »`; break;
    case 'PreToolUse': detail = `${e.tool_name} ${short(what)}`; break;
    case 'PostToolUse': {
      const r = e.tool_response;
      const size = typeof r === 'string' ? r.length : JSON.stringify(r ?? '').length;
      detail = `${e.tool_name} ${short(what, 50)} → ${size} car.`; break;
    }
    case 'PostToolUseFailure': detail = `${e.tool_name} ${short(what, 50)} → échec`; break;
    case 'SubagentStart': case 'SubagentStop': detail = `${e.agent_type ?? ''} ${e.agent_id ?? ''}`; break;
    case 'Stop': detail = 'fin du tour'; break;
    case 'PreCompact': case 'PostCompact': detail = `trigger=${e.trigger ?? ''}`; break;
    case 'Notification': detail = short(e.message); break;
    case 'SessionEnd': detail = `reason=${e.reason}`; break;
    default: detail = '';
  }
  const who = e.agent_type ? `[${e.agent_type}] ` : '';
  const t = new Date().toTimeString().slice(0, 8);
  const line = `${t}  ${String(e.hook_event_name).padEnd(17)} ${who}${detail}\n`;
  try {
    fs.mkdirSync(path.join(dir, '.claude'), { recursive: true });
    fs.appendFileSync(path.join(dir, '.claude', 'journal.log'), line);
  } catch { /* le journal ne doit jamais gêner la session */ }
  process.exit(0);
});
