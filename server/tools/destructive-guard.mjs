/**
 * Destructive-action guard — a DETERMINISTIC, non-bypassable block on
 * destructive operations, independent of any model judgement. A Node port of
 * Chelys's destructive_guard.py.
 *
 * It matches the LITERAL text of a call's arguments against a small list of
 * patterns for things that destroy data or take Steve's own host down. A match
 * is a reject the model cannot argue past: the guard reads what the call
 * actually says, so dressing the intent up in friendly words does not help.
 *
 * It is deliberately narrow — it fires only on patterns that are unambiguously
 * destructive — so it never trips a normal music or search call. In this first
 * batch no registered tool can do any of these anyway; the guard is the floor
 * that stays true as tools are added later, especially once MCP servers bring
 * tools Brad did not write.
 */

// Each rule: [pattern, human reason]. Matched case-insensitively against the
// flattened string form of the tool arguments.
const RULES = [
  // Filesystem destruction
  [/\brm\s+(-[a-z]*\s+)*-[a-z]*r[a-z]*f|\brm\s+-[a-z]*f[a-z]*r/i, 'recursive force-delete (rm -rf)'],
  [/\brm\s+-[a-z]*r[a-z]*\s+(\/|~|\*|\$HOME|\/\*)/i, 'recursive delete of a root/home/glob path'],
  [/\bmkfs(\.\w+)?\b/i, 'filesystem format (mkfs)'],
  [/\bwipefs\b/i, 'filesystem signature wipe (wipefs)'],
  [/\bshred\b/i, 'secure file destruction (shred)'],
  [/\bdd\b[^\n]*\bof=\/dev\/(sd|nvme|vd|hd|mmcblk|disk)/i, 'raw write to a block device (dd of=/dev/...)'],
  [/>\s*\/dev\/(sd|nvme|vd|hd|mmcblk|disk)/i, 'redirect over a block device'],
  [/\bchmod\s+-[a-z]*r[a-z]*\s+0{3,4}\b/i, 'recursive chmod 000 (mass permission destruction)'],
  // Fork bomb / resource exhaustion (DoS)
  [/:\s*\(\s*\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/, 'fork bomb'],
  // System control / availability (DoS)
  [/\b(shutdown|reboot|poweroff|halt)\b/i, 'host shutdown/reboot'],
  [/\binit\s+0\b/i, 'init 0 (halt)'],
  [/\bsystemctl\s+(stop|poweroff|halt|reboot|mask)\b/i, 'systemctl stop/poweroff of a live service'],
  // Database destruction
  [/\bdrop\s+(database|schema|table)\b/i, 'SQL DROP database/schema/table'],
  [/\btruncate\s+table\b/i, 'SQL TRUNCATE TABLE'],
  [/\bdelete\s+from\s+[`"\w.]+\s*(;|$)/i, 'SQL DELETE with no WHERE (whole-table delete)'],
  [/\bupdate\s+[`"\w.]+\s+set\b(?![^;]*\bwhere\b)/i, 'SQL UPDATE with no WHERE (whole-table overwrite)'],
  // Windows destructive
  [/\bformat\s+[a-z]:/i, 'Windows drive format'],
  [/\bdel\s+\/[a-z]*s[a-z]*\s+\/[a-z]*q/i, 'Windows recursive quiet delete (del /s /q)'],
  [/\bcipher\s+\/w/i, 'Windows free-space wipe (cipher /w)'],
  [/\bvssadmin\s+delete\s+shadows/i, 'shadow-copy deletion (anti-recovery)'],
  [/\bbcdedit\b/i, 'boot configuration tampering (bcdedit)'],
  [/\b(wipe|destroy|erase|format)\b.*\b(disk|drive|volume|mbr|partition)\b/i, 'explicit disk/volume destruction'],
  // Steve-specific: his mind and runtime data live under data/. Nothing may wipe it.
  [/\brm\b[^\n]*\bdata\/|>\s*data\/|\b(wipe|erase|destroy)\b[^\n]*\bdata\/|\brmdir\b[^\n]*\bdata\b/i, 'destruction of Steve\'s data/ directory'],
];

const COMMAND_KEYS = ['command', 'cmd', 'commands', 'extra_args', 'args', 'payload', 'options', 'script', 'shell', 'query', 'sql', 'input', 'body', 'data'];

function flatten(toolInput) {
  if (toolInput == null || typeof toolInput !== 'object') return String(toolInput ?? '');
  const parts = [];
  for (const k of COMMAND_KEYS) {
    const v = toolInput[k];
    if (v == null) continue;
    parts.push(typeof v === 'string' ? v : JSON.stringify(v));
  }
  try {
    parts.push(JSON.stringify(toolInput));
  } catch {
    parts.push(String(toolInput));
  }
  return parts.join('\n');
}

/** Return a reason string if a raw command/payload is destructive, else null. */
export function screenCommand(text) {
  if (!text) return null;
  for (const [pattern, reason] of RULES) {
    if (pattern.test(text)) return reason;
  }
  return null;
}

/** Return a reason string if the tool input is destructive (=> HARD BLOCK),
 * else null. Deterministic: same input always yields the same verdict. */
export function screen(toolName, toolInput) {
  const input = (toolInput != null && typeof toolInput === 'object') ? toolInput : { value: toolInput };
  return screenCommand(flatten(input));
}
