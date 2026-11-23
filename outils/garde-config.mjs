#!/usr/bin/env node
// Hook PreToolUse « garde-config » : interdit à Claude de modifier sa propre
// configuration (.claude/settings*.json). La décision est renvoyée en JSON :
// Claude Code annule l'appel d'outil et transmet la raison au modèle.
let raw = '';
process.stdin.on('data', (c) => (raw += c));
process.stdin.on('end', () => {
  let e = {};
  try { e = JSON.parse(raw); } catch { process.exit(0); }
  const file = String(e.tool_input?.file_path ?? '').replace(/\\/g, '/');
  if (/\/\.claude\/settings(\.local)?\.json$/.test(file)) {
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: `garde-config : la configuration de Claude Code (${file.split('/').slice(-2).join('/')}) se modifie à la main, pas par l'agent.`,
      },
    }));
  }
  process.exit(0);
});
