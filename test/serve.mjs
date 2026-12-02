// 本地预览：用模拟的飞书数据跑单文件版 Worker（node test/serve.mjs）
import http from 'node:http';
import { installMockFeishu, ENV } from './mock.mjs';

installMockFeishu();
const { default: worker } = await import('../dist/worker.js');

http
  .createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const request = new Request(`http://localhost:8787${req.url}`, {
      method: req.method,
      headers: req.headers,
      body: ['GET', 'HEAD'].includes(req.method) ? undefined : body,
      duplex: 'half',
    });
    const r = await worker.fetch(request, ENV);
    const headers = Object.fromEntries(r.headers);
    if (headers['set-cookie']) headers['set-cookie'] = headers['set-cookie'].replace('; Secure', '');
    res.writeHead(r.status, headers);
    res.end(Buffer.from(await r.arrayBuffer()));
  })
  .listen(8787, () => console.log('http://localhost:8787'));
