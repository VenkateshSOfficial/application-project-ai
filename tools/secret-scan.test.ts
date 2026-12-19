import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';

/**
 * Dependency-free secret scan (NFR-004, DR-010). Scans git-tracked files plus untracked files that are not
 * ignored (so it also works before the first commit). Findings print the file and line, never the value.
 */
const run = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SELF = 'tools/secret-scan.test.ts';
const SKIP = [/(^|\/)package-lock\.json$/, /\.(svg|png|jpg|ico|woff2?)$/];
const PLACEHOLDER = /^example-/;

export interface Finding {
  file: string;
  line: number;
  rule: string;
}

const CONNECTION =
  /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqps?):\/\/([^\s:@/'"`]+):([^\s@/'"`]+)@/i;
const PRIVATE_KEY = /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/;
const QUOTED_ASSIGNMENT =
  /\b(?:password|passwd|secret|api[_-]?key|token)\b["']?\s*[:=]\s*(['"`])([^'"`\s]{8,})\1/i;
const ENV_ASSIGNMENT = /^\s*[A-Z0-9_]*(?:PASSWORD|SECRET|TOKEN|API_KEY)\s*=\s*(\S+)\s*$/;

export function scanText(file: string, text: string): Finding[] {
  const findings: Finding[] = [];
  text.split(/\r?\n/).forEach((line, i) => {
    const at = (rule: string) => findings.push({ file, line: i + 1, rule });
    const conn = CONNECTION.exec(line);
    if (conn && !PLACEHOLDER.test(conn[2] ?? '')) at('connection string with credentials');
    if (PRIVATE_KEY.test(line)) at('private key block');
    const quoted = QUOTED_ASSIGNMENT.exec(line);
    if (quoted && !PLACEHOLDER.test(quoted[2] ?? '') && !(quoted[2] ?? '').includes('${'))
      at('literal credential assignment');
    const env = ENV_ASSIGNMENT.exec(line);
    if (env && !PLACEHOLDER.test(env[1] ?? '') && !/^\$\{/.test(env[1] ?? ''))
      at('literal credential in env-style line');
  });
  return findings;
}

async function trackedFiles(): Promise<string[]> {
  const { stdout } = await run('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    cwd: root,
    maxBuffer: 10_000_000,
  });
  return stdout
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
}

describe('secret scan rules', () => {
  it('flags a real-looking connection string, a private key and a literal token', () => {
    const fakeUrl = ['postgres', '://', 'alice', ':', 'hunter22', '@', 'db.internal', '/shop'].join('');
    expect(scanText('a.ts', `const u = '${fakeUrl}'`)).toHaveLength(1);
    expect(scanText('k.pem', ['-----BEGIN', 'RSA PRIVATE KEY-----'].join(' '))).toHaveLength(1);
    expect(scanText('a.ts', "const token = 'abcdefgh12345678'")).toHaveLength(1);
    expect(scanText('.x', 'DB_PASSWORD=realvalue123')).toHaveLength(1);
  });
  it('allows example- placeholders and references', () => {
    expect(
      scanText('a.ts', "const u = 'postgres://example-user:example-password@localhost:5432/shop'"),
    ).toEqual([]);
    expect(scanText('a.ts', "const password = 'example-pass1'")).toEqual([]);
    expect(scanText('.x', 'POSTGRES_PASSWORD=example-password')).toEqual([]);
    expect(scanText('c.yml', 'POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?set it}')).toEqual([]);
    expect(scanText('a.ts', 'const password = PASSWORD;')).toEqual([]);
  });
});

describe('repository secret scan (NFR-004)', () => {
  it('finds no credentials in tracked or to-be-tracked files, and no real env file is tracked', async () => {
    const files = (await trackedFiles()).filter((f) => f !== SELF && !SKIP.some((re) => re.test(f)));
    expect(files.length).toBeGreaterThan(0);
    const envFiles = files.filter((f) => /(^|\/)\.env(\..+)?$/.test(f) && !f.endsWith('.env.example'));
    expect(envFiles).toEqual([]);
    const findings: Finding[] = [];
    for (const file of files) {
      let text: string;
      try {
        text = await readFile(path.join(root, file), 'utf8');
      } catch {
        continue; // deleted or unreadable file
      }
      findings.push(...scanText(file, text));
    }
    expect(findings).toEqual([]);
  });
});
