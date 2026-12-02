// 生成单文件版 dist/worker.js：把 public/ 里的页面内嵌进 Worker，
// 方便在 Cloudflare 网页后台（不装 wrangler）直接粘贴部署。
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };

const assets = {};
for (const name of readdirSync(join(root, 'public'))) {
  const type = types[extname(name)];
  if (type) assets[`/${name}`] = { type, body: readFileSync(join(root, 'public', name), 'utf8') };
}

const worker = readFileSync(join(root, 'src', 'worker.js'), 'utf8');
const out = `// 自动生成：node scripts/bundle.mjs —— 不要手改，改 src/ 和 public/ 后重新生成\nglobalThis.EMBEDDED_ASSETS = ${JSON.stringify(assets)};\n\n${worker}`;
mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'dist', 'worker.js'), out);
console.log(`dist/worker.js 已生成（${(out.length / 1024).toFixed(1)} KB，内嵌 ${Object.keys(assets).length} 个文件）`);
