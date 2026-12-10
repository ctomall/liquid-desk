#!/usr/bin/env node
// Identity CLI：初始化 demo 公司/owner，或启动 HTTP 内核。
// 用法：
//   node services/identity/src/cli.mjs seed [--db path] [--company Acme] [--slug acme] [--email owner@acme.test] [--password ...]
//   node services/identity/src/cli.mjs serve [--db path] [--port 4310] [--host 127.0.0.1]
// 注意：demo 密码只用于本机验证；生产必须换密钥/密码并加限流、TLS、CORS 白名单。

import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { bootstrapCompany, openDatabase } from './db.mjs';
import { startServer } from './http.mjs';

const DEFAULT_DB = resolve('services/identity/data/identity.sqlite');

async function ensureDir(path) {
  await mkdir(dirname(resolve(path)), { recursive: true });
}

async function seed(values) {
  const dbPath = values.db ?? DEFAULT_DB;
  await ensureDir(dbPath);
  const db = openDatabase(dbPath);
  try {
    const result = bootstrapCompany(db, {
      name: values.company ?? 'Demo Company',
      slug: values.slug ?? 'demo',
      ownerEmail: values.email ?? 'owner@demo.test',
      ownerPassword: values.password ?? 'ChangeMe!123',
      ownerName: values.name ?? 'Demo Owner',
      platformAdmin: true,
    });
    console.log(JSON.stringify({
      ok: true,
      db: dbPath,
      company: { id: result.company.id, name: result.company.name, slug: result.company.slug },
      user: { id: result.userId, email: values.email ?? 'owner@demo.test' },
      password: values.password ?? 'ChangeMe!123',
      warning: 'demo only: change password, add rate limiting/TLS before production',
    }, null, 2));
  } finally {
    db.close();
  }
}

async function serve(values) {
  const dbPath = values.db ?? DEFAULT_DB;
  await ensureDir(dbPath);
  const db = openDatabase(dbPath);
  const { server, url } = await startServer(db, {
    port: Number(values.port ?? 4310),
    host: values.host ?? '127.0.0.1',
  });
  console.log(JSON.stringify({ ok: true, db: dbPath, url, health: `${url}/api/health` }, null, 2));
  const shutdown = () => {
    server.close(() => {
      db.close();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      db: { type: 'string' },
      company: { type: 'string' },
      slug: { type: 'string' },
      email: { type: 'string' },
      password: { type: 'string' },
      name: { type: 'string' },
      port: { type: 'string' },
      host: { type: 'string' },
      help: { type: 'boolean' },
    },
  });
  const command = positionals[0];
  if (!command || values.help) {
    console.log('node services/identity/src/cli.mjs seed|serve [--db path] [--port 4310]');
    return;
  }
  if (command === 'seed') return seed(values);
  if (command === 'serve') return serve(values);
  throw new Error(`未知命令: ${command}`);
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((error) => {
    console.error(error?.stack ?? error?.message ?? error);
    process.exitCode = 1;
  });
}
