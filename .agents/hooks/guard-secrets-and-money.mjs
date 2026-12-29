import { runPreToolUse } from './agent-hook.mjs';

const WRITE_TOOLS = new Set([
  'Edit',
  'MultiEdit',
  'Write',
  'edit_file',
  'write_file',
  'write_to_file',
  'replace_file_content',
  'multi_replace_file_content',
]);

const ENV_FILE_RE = /(^|[\\/\s'"])\.env(\.[a-z0-9_-]+)?($|[\s'"\\/;])/i;
const ENV_EXAMPLE_RE = /\.env\.example\b/i;
const FLOAT_MONEY_RE =
  /(amount|balance|price|total|share|kopeck)[^\n]{0,40}\b(float4?|float8|double\s+precision|real|numeric|money|decimal\s*\()\b/i;
const FORCE_GIT_RE =
  /\bgit\s+push\b[^|;&]*(--force\b|--force-with-lease\b|\s-f\b|\s\+[a-z0-9_/-]+)|\bgit\s+reset\s+--hard\b/i;

runPreToolUse(({ tool, args, strings }) => {
  const pathArg = String(args.file_path ?? args.path ?? args.Path ?? args.TargetFile ?? '');

  if (pathArg && ENV_FILE_RE.test(pathArg) && !ENV_EXAMPLE_RE.test(pathArg)) {
    return `Blocked: refusing automated access to secret env file (${pathArg}). Edit .env.example or manage runtime secrets outside git.`;
  }

  if (WRITE_TOOLS.has(tool)) {
    const content = String(
      args.content ??
        args.Content ??
        args.CodeContent ??
        args.new_string ??
        args.Replacement ??
        args.ReplacementContent ??
        ''
    );
    if (FLOAT_MONEY_RE.test(content) && /migration|entity|schema/i.test(pathArg)) {
      return 'Blocked: money columns in entities/migrations must use integer kopecks (INTEGER/BIGINT), never float/real/double/numeric.';
    }
  }

  if (tool === 'Bash' || tool === 'run_command') {
    const cmd = strings.join(' ');
    if (ENV_FILE_RE.test(cmd) && !ENV_EXAMPLE_RE.test(cmd) && !/\bcp\s+\.env\.example\s+\.env\b/i.test(cmd)) {
      return 'Blocked: shell command touches a secret .env file. Manage runtime secrets manually outside agent transcripts.';
    }
    if (FORCE_GIT_RE.test(cmd)) {
      return 'Blocked: destructive git history rewrite detected. Run manually if truly intended.';
    }
  }

  return null;
});
