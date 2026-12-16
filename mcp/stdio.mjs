#!/usr/bin/env node
/* svgcase local stdio MCP server (MIT License)
 * Usage:
 *   node mcp/stdio.mjs
 *   node mcp/stdio.mjs --repo /path/to/svgcase
 *   SVGCASE_REPO_DIR=/path/to/svgcase node mcp/stdio.mjs
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { createSvgcaseMcpServer, prepareBundledIndex } from './core.mjs';
import { mcpIndex, searchIndex } from './edge-index.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ID_RE = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

function resolveRepoDir(argv) {
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--repo' && argv[i + 1]) return path.resolve(argv[i + 1]);
    if (argv[i].startsWith('--repo=')) return path.resolve(argv[i].slice(7));
  }
  if (process.env.SVGCASE_REPO_DIR) return path.resolve(process.env.SVGCASE_REPO_DIR);
  return path.resolve(__dirname, '..');
}

export function createFsLoader(repoDir) {
  // Only the adjacent checkout is covered by the generated postings.
  // Explicit alternate repositories keep their own JSON catalog and search.
  const bundled = path.resolve(repoDir) === path.resolve(__dirname, '..');
  if (bundled) prepareBundledIndex(mcpIndex, searchIndex);
  const metaCache = new Map();
  const grayCache = new Map();
  const colorCache = new Map();
  const docCache = new Map();

  async function readTextSafe(filePath) {
    try {
      return await fs.readFile(filePath, 'utf8');
    } catch (err) {
      if (err && err.code === 'ENOENT') return null;
      throw err;
    }
  }

  return {
    async getManifest() {
      return JSON.parse(await fs.readFile(path.join(repoDir, 'manifest.json'), 'utf8'));
    },
    async getSearchIndex() {
      if (bundled) return searchIndex;
      return JSON.parse(await fs.readFile(path.join(repoDir, 'search-index.json'), 'utf8'));
    },
    async getMcpIndex() {
      if (bundled) return mcpIndex;
      const raw = await readTextSafe(path.join(repoDir, 'mcp-index.json'));
      return raw ? JSON.parse(raw) : null;
    },
    async getMeta(id) {
      if (!ID_RE.test(id)) return null;
      if (metaCache.has(id)) return metaCache.get(id);
      const raw = await readTextSafe(path.join(repoDir, 'meta', `${id}.json`));
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed) metaCache.set(id, parsed);
      return parsed;
    },
    async getGraySvg(id) {
      if (!ID_RE.test(id)) return null;
      if (grayCache.has(id)) return grayCache.get(id);
      const raw = await readTextSafe(path.join(repoDir, 'icons', `${id}.svg`));
      if (raw) grayCache.set(id, raw);
      return raw;
    },
    async getColorSvg(id) {
      if (!ID_RE.test(id)) return null;
      if (colorCache.has(id)) return colorCache.get(id);
      const raw = await readTextSafe(path.join(repoDir, 'icons-color', `${id}.svg`));
      if (raw) colorCache.set(id, raw);
      return raw;
    },
    async getDoc(name) {
      if (name !== 'PROMPT.md' && name !== 'DESIGN.md') return null;
      if (docCache.has(name)) return docCache.get(name);
      const raw = await readTextSafe(path.join(repoDir, 'skills', 'svgcase-mineral-plate', name));
      if (raw) docCache.set(name, raw);
      return raw;
    }
  };
}

async function main() {
  const repoDir = resolveRepoDir(process.argv);
  const server = createSvgcaseMcpServer(createFsLoader(repoDir));

  // Warm index lazily or on first call; keep stdout exclusively for JSON-RPC messages
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });

  rl.on('line', async line => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let payload;
    try {
      payload = JSON.parse(trimmed);
    } catch (err) {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: `Parse error: ${err.message}` }
      }) + '\n');
      return;
    }
    try {
      const { body } = await server.handleJsonRpc(payload);
      if (body !== null) {
        process.stdout.write(JSON.stringify(body) + '\n');
      }
    } catch (err) {
      process.stderr.write(`[svgcase-mcp] internal error: ${err.stack || err}\n`);
      if (payload && !Array.isArray(payload) && payload.id !== undefined) {
        process.stdout.write(JSON.stringify({
          jsonrpc: '2.0',
          id: payload.id,
          error: { code: -32603, message: err.message || String(err) }
        }) + '\n');
      }
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(err => {
    process.stderr.write(`[svgcase-mcp] fatal: ${err.stack || err}\n`);
    process.exit(1);
  });
}
