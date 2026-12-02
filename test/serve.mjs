// 本地预览：用模拟的飞书数据跑单文件版 Worker（node test/serve.mjs）
import http from 'node:http';
import { installMockFeishu, ENV } from './mock.mjs';

const db = installMockFeishu();
// 额外的“长类型名”数据，用来检查标签排版
const longTypes = ['吃：正餐（早中晚餐）', '吃：正餐以外（烘焙、零食、小吃等）', '住（已订）'];
db.fields.find((f) => f.field_name === '类型').property.options.push(...longTypes.map((name) => ({ name })));
db.records.push(
  { record_id: 'recLong001', created_time: 5, fields: { 店名: 'DunDun Bakery&Cafe', 类型: longTypes[1], 区域: '金水区', 来源平台: 'B站', 推荐指数: 1, 推荐理由: '以相对较低的价格购买物超所值的烘焙产品', 提议人: '小明', '预算(人均)': '以购买数量而定（高德40左右）' } },
  { record_id: 'recLong002', created_time: 6, fields: { 店名: '奈斯酒店(郑州大卫城二七广场店)', 类型: longTypes[2], 区域: '金水区', 来源平台: '抖音', 推荐指数: 5, 提议人: '小明', '预算(人均)': '184' } },
  { record_id: 'recLong003', created_time: 7, fields: { 店名: '穆彦华逍遥镇胡辣汤（岗坡路店）', 类型: longTypes[0], 区域: '中原区', 来源平台: '其他', 推荐指数: 5, 推荐理由: '胡辣汤这一块', 提议人: '🍺🌱', '预算(人均)': '14' } },
);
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
