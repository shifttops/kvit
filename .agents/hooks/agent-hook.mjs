// Shared PreToolUse adapter for Claude Code and Antigravity CLI (agy).
// Claude sends {tool_name, tool_input} and blocks on exit 2 + stderr.
// agy sends {toolCall: {name, args}} and reads stdout, where `decision` is required for PreToolUse:
// "deny" blocks; "ask" hands the call back to agy's normal permission flow (an empty `{}` is read
// as a deny with no reason, and "allow" would skip agy's permission prompts, so neither is used).
// Fails closed: unreadable input or an error inside a check blocks the call.

function collectStrings(value, out = []) {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => collectStrings(v, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => collectStrings(v, out));
  return out;
}

function block(isAgy, reason) {
  if (isAgy !== false) process.stdout.write(JSON.stringify({ decision: 'deny', reason }) + '\n');
  if (isAgy !== true) process.stderr.write(reason + '\n');
  process.exit(isAgy === true ? 0 : 2);
}

export function runPreToolUse(check) {
  let raw = '';
  process.stdin.on('data', (chunk) => (raw += chunk));
  process.stdin.on('end', () => {
    let input;
    try {
      input = JSON.parse(raw);
    } catch {
      block(null, 'Blocked: the PreToolUse hook could not read its input, so it fails closed.');
    }
    const isAgy = Boolean(input?.toolCall);
    try {
      const tool = isAgy ? input.toolCall.name : input.tool_name;
      const args = (isAgy ? input.toolCall.args : input.tool_input) ?? {};
      const reason = check({ tool: String(tool ?? ''), args, strings: collectStrings(args) });
      if (!reason) {
        if (isAgy) process.stdout.write(JSON.stringify({ decision: 'ask' }) + '\n');
        process.exit(0);
      }
      block(isAgy, reason);
    } catch (err) {
      block(isAgy, `Blocked: the PreToolUse hook failed (${err?.message ?? err}), so it fails closed.`);
    }
  });
}
