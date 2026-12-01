#!/usr/bin/env node
/**
 * Fails if a privileged secret could reach the public: the built bundle (dist/) or any file
 * tracked by git. The repository and the bundle are public — only the project URL and the
 * publishable (anon) key may appear.
 *
 * Usage: node scripts/check-secrets.mjs            (dist/ + tracked files)
 *        node scripts/check-secrets.mjs --repo-only
 */
import { execSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const PATTERNS = [
  { name: 'Supabase secret key', re: /sb_secret_[A-Za-z0-9_-]{10,}/g },
  { name: 'Postgres connection string with password', re: /postgres(?:ql)?:\/\/[^\s"'`:@/]+:[^\s"'`@/]+@(?!127\.0\.0\.1|localhost)[^\s"'`]+/g },
  { name: 'Private key', re: /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/g },
]
const JWT = /eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g
const TEXT_FILE = /\.(?:js|mjs|cjs|jsx|ts|tsx|json|jsonc|html|css|map|md|sql|toml|ya?ml|env|txt|example)$|^\.env/i

function jwtRole(token) {
  try {
    return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')).role ?? null
  } catch {
    return null
  }
}

function scan(file, text) {
  const problems = []
  for (const { name, re } of PATTERNS) for (const m of text.matchAll(re)) problems.push(`${file}: ${name} (${m[0].slice(0, 16)}…)`)
  for (const m of text.matchAll(JWT)) {
    const role = jwtRole(m[0])
    if (role && role !== 'anon') problems.push(`${file}: JWT with role "${role}"`)
  }
  return problems
}

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [path]
  })
}

const problems = []

// Public build-time variables must never look like secrets.
for (const key of Object.keys(process.env)) {
  if (/^VITE_.*(SECRET|SERVICE|PASSWORD|PRIVATE)/i.test(key)) problems.push(`environment: ${key} would be embedded in the public bundle`)
}

const repoOnly = process.argv.includes('--repo-only')
if (!repoOnly) {
  if (!existsSync('dist')) {
    console.error('dist/ not found — run `npm run build` first.')
    process.exit(2)
  }
  for (const file of walk('dist')) if (TEXT_FILE.test(file)) problems.push(...scan(file, readFileSync(file, 'utf8')))
}

const tracked = execSync('git ls-files', { encoding: 'utf8' }).split('\n').filter((f) => f && TEXT_FILE.test(f) && existsSync(f))
for (const file of tracked) {
  if (file === 'package-lock.json') continue
  problems.push(...scan(file, readFileSync(file, 'utf8')))
  if (/(^|\/)\.env(\.|$)/.test(file) && !file.endsWith('.env.example')) problems.push(`${file}: environment files must not be committed`)
}

if (problems.length > 0) {
  console.error(`✗ Possible secrets found:\n  ${problems.join('\n  ')}`)
  process.exit(1)
}
console.log(`✓ No secrets found (${repoOnly ? '' : 'dist/ and '}${tracked.length} tracked files).`)
