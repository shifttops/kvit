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

const ENV_SAFE_TOKEN_RE =
  /(^|[\\/\s'"`<>|():;=&,])\.env\.(example|sample|template)(?=$|[\s'"`\\/<>|():;&,])/gi;
const ENV_FILE_RE =
  /(^|[\\/\s'"`<>|():;=&,])\.env(\.[a-z0-9_.-]+)?($|[\s'"`\\/<>|():;&,])/i;
const SAFE_CP_ENV_RE =
  /^cp\s+(?:\.\/)?\.env\.(?:example|sample|template)\s+(?:\.\/)?\.env$/i;
const FLOAT_MONEY_RE =
  /(amount|balance|price|total|share|kopeck)[^\n]{0,40}\b(float4?|float8|double\s+precision|real|numeric|money|decimal\s*\()\b/i;
const GIT_GLOBAL_OPTS =
  '(?:\\s+(?:-[Cc](?:\\s+(?:"[^"]*"|\'[^\']*\'|\\S+)|\\S+)|--(?:git-dir|work-tree|namespace|config-env|super-prefix)(?:=|\\s+)(?:"[^"]*"|\'[^\']*\'|\\S+)|--[a-z-]+(?:=(?:"[^"]*"|\'[^\']*\'|\\S+))?|-[a-zA-Z]))*';
const FORCE_GIT_RE = new RegExp(
  `\\bgit${GIT_GLOBAL_OPTS}\\s+push\\b[^|;&]*(?:--force(?:-with-lease|-if-includes)?\\b|\\s-[a-zA-Z]*f[a-zA-Z]*\\b|\\s\\+[a-z0-9_./-]+)|\\bgit${GIT_GLOBAL_OPTS}\\s+reset\\b[^|;&]*--hard\\b`,
  'i'
);

function hasSecretEnvRef(text) {
  const stripped = text.replace(ENV_SAFE_TOKEN_RE, '$1');
  return ENV_FILE_RE.test(stripped);
}

function collectWriteContent(args) {
  const parts = [];
  for (const key of [
    'content',
    'Content',
    'CodeContent',
    'new_string',
    'Replacement',
    'ReplacementContent',
  ]) {
    if (typeof args[key] === 'string') parts.push(args[key]);
  }
  for (const listKey of ['edits', 'Edits', 'ReplacementChunks']) {
    if (Array.isArray(args[listKey])) {
      for (const item of args[listKey]) {
        if (item && typeof item === 'object') {
          for (const field of ['new_string', 'Replacement', 'ReplacementContent']) {
            if (typeof item[field] === 'string') parts.push(item[field]);
          }
        }
      }
    }
  }
  return parts.join('\n');
}

runPreToolUse(({ tool, args, strings }) => {
  const pathArg = String(args.file_path ?? args.path ?? args.Path ?? args.TargetFile ?? '');

  if (pathArg && hasSecretEnvRef(pathArg)) {
    return `Blocked: refusing automated access to secret env file (${pathArg}). Edit .env.example or manage runtime secrets outside git.`;
  }

  if (WRITE_TOOLS.has(tool)) {
    const content = collectWriteContent(args);
    if (FLOAT_MONEY_RE.test(content) && /migration|entity|schema/i.test(pathArg)) {
      return 'Blocked: money columns in entities/migrations must use integer kopecks (INTEGER/BIGINT), never float/real/double/numeric.';
    }
  }

  if (tool === 'Bash' || tool === 'run_command') {
    const cmd = strings.join(' ');
    if (!SAFE_CP_ENV_RE.test(cmd.trim()) && hasSecretEnvRef(cmd)) {
      return 'Blocked: shell command touches a secret .env file. Manage runtime secrets manually outside agent transcripts.';
    }
    if (FORCE_GIT_RE.test(cmd)) {
      return 'Blocked: destructive git history rewrite detected. Run manually if truly intended.';
    }
  }

  return null;
});
