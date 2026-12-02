import assert from 'node:assert/strict';
import { installMockFeishu, ENV } from './mock.mjs';

const db = installMockFeishu();
const { default: worker } = await import('../src/worker.js');

const BASE = 'https://trip.example.com';
let cookie = '';
async function call(path, { method = 'GET', body, form, env = ENV, origin } = {}) {
  const headers = {};
  if (cookie) headers.Cookie = cookie;
  if (origin) headers.Origin = origin;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) { payload = JSON.stringify(body); headers['Content-Type'] = 'application/json'; }
  const res = await worker.fetch(new Request(BASE + path, { method, headers, body: payload }), env);
  const set = res.headers.get('Set-Cookie');
  if (set) cookie = set.split(';')[0];
  const type = res.headers.get('Content-Type') || '';
  return { status: res.status, data: type.includes('json') ? await res.json() : await res.arrayBuffer(), type };
}

let r;
// 未登录
r = await call('/api/data');
assert.equal(r.status, 401);

// 缺配置
r = await call('/api/data', { env: { ...ENV, FEISHU_APP_SECRET: '' } });
assert.equal(r.status, 500);
assert.match(r.data.error, /FEISHU_APP_SECRET/);

// 口令错误 / 正确
r = await call('/api/login', { method: 'POST', body: { password: 'wrong' } });
assert.equal(r.status, 401);
assert.equal(cookie, '');
r = await call('/api/login', { method: 'POST', body: { password: 'test-password' } });
assert.equal(r.status, 200);
assert.match(cookie, /^tp_session=\d+\./);

// 伪造 cookie 无效
const good = cookie;
cookie = good.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A'));
r = await call('/api/data');
assert.equal(r.status, 401);
cookie = good;

// 读数据（首次会自动建“想去的人”列）
r = await call('/api/data');
assert.equal(r.status, 200);
assert.ok(db.writes.some((w) => w.createField?.field_name === '想去的人'));
assert.equal(r.data.records.length, 3, '空行应被过滤');
const a = r.data.records.find((x) => x.id === 'recA1b2c3');
assert.equal(a.name, '中村藤吉 本店');
assert.equal(a.reason, '抹茶冻巨好吃，排队也值');
assert.equal(a.proposer, '小明');
assert.deepEqual(a.voters, ['小明', '小红']);
assert.deepEqual(a.link, { url: 'https://example.com/note/1', text: '小红书笔记' });
assert.deepEqual(a.location, { lng: 135.8001, lat: 34.8899, name: '中村藤吉本店', address: '京都府宇治市宇治壱番10' });
assert.equal(a.rating, 5);
assert.equal(a.day, 'Day 1');
assert.deepEqual(r.data.meta.day.options, ['Day 1', 'Day 2', 'Day 3', '待定']);
assert.equal(r.data.meta.hours.name, '营业时间|休息日');
const b = r.data.records.find((x) => x.id === 'recD4e5f6');
assert.deepEqual(b.cover, [{ token: 'boxcnFAKEtoken123', name: 'a.jpg' }]);

// 投票：加上再取消
r = await call('/api/records/recD4e5f6/vote', { method: 'POST', body: { name: '小明' } });
assert.deepEqual(r.data, { ok: true, voters: ['小明'], voted: true });
r = await call('/api/records/recD4e5f6/vote', { method: 'POST', body: { name: '小明' } });
assert.deepEqual(r.data.voters, []);
assert.equal(db.records[1].fields['想去的人'], undefined, '没人投时清空');
r = await call('/api/records/bad-id/vote', { method: 'POST', body: { name: 'x' } });
assert.equal(r.status, 400);

// 跨站请求被拒
r = await call('/api/records/recD4e5f6/vote', { method: 'POST', body: { name: 'x' }, origin: 'https://evil.example' });
assert.equal(r.status, 403);

// 行程
r = await call('/api/records/recG7h8i9/day', { method: 'POST', body: { day: 'Day 2' } });
assert.equal(r.status, 200);
assert.equal(db.records[2].fields['行程安排'], 'Day 2');
r = await call('/api/records/recG7h8i9/day', { method: 'POST', body: { day: 'Day 99' } });
assert.equal(r.status, 400);

// 上传图片
const form = new FormData();
form.append('file', new File([new Uint8Array([1, 2, 3])], 'x.png', { type: 'image/png' }));
r = await call('/api/upload', { method: 'POST', form });
assert.deepEqual(r.data, { ok: true, token: 'boxcnUPLOADED123' });
const bad = new FormData();
bad.append('file', new File(['hi'], 'x.txt', { type: 'text/plain' }));
r = await call('/api/upload', { method: 'POST', form: bad });
assert.equal(r.status, 415);

// 新建
r = await call('/api/records', {
  method: 'POST',
  body: { name: '伏见稻荷', type: '景点', area: '伏见', link: 'https://b23.tv/abc', rating: 4, proposer: '阿杰', location: { lat: 34.9671, lng: 135.7727 }, coverToken: 'boxcnUPLOADED123', reason: '千本鸟居' },
});
assert.equal(r.status, 200);
const created = db.writes.findLast((w) => w.create).create;
assert.deepEqual(created, {
  店名: '伏见稻荷', 类型: '景点', 区域: '伏见', 推荐理由: '千本鸟居', 提议人: '阿杰', 想去的人: '阿杰',
  链接: { text: 'https://b23.tv/abc', link: 'https://b23.tv/abc' }, 推荐指数: 4,
  位置: '135.772700,34.967100', 封面图: [{ file_token: 'boxcnUPLOADED123' }],
});
r = await call('/api/records', { method: 'POST', body: { name: '' } });
assert.equal(r.status, 400);
r = await call('/api/records', { method: 'POST', body: { name: 'x', link: 'javascript:alert(1)' } });
assert.equal(r.status, 400);

// 新建后缓存失效，能读到 4 家
r = await call('/api/data');
assert.equal(r.data.records.length, 4);

// 编辑：改字段、清空字段、换位置、删封面；没带的字段不动
r = await call('/api/records/recD4e5f6', {
  method: 'PUT',
  body: { name: '岚山竹林小径', reason: '', rating: 0, area: '岚山', location: { lat: 35.017, lng: 135.6713 }, removeCover: true },
});
assert.equal(r.status, 200);
const upd = db.writes.findLast((w) => w.update === 'recD4e5f6').fields;
assert.deepEqual(upd, { 店名: '岚山竹林小径', 区域: '岚山', 推荐理由: null, 推荐指数: null, 位置: '135.671300,35.017000', 封面图: null });
const rec = db.records.find((x) => x.record_id === 'recD4e5f6').fields;
assert.equal(rec['来源平台'], 'B站', '没提交的字段保持不变');
assert.equal(rec['推荐理由'], undefined);
r = await call('/api/records/recD4e5f6', { method: 'PUT', body: { name: '  ' } });
assert.equal(r.status, 400, '编辑时店名不能清空');
r = await call('/api/records/recD4e5f6', { method: 'PUT', body: { location: null } });
assert.equal(db.writes.findLast((w) => w.update === 'recD4e5f6').fields['位置'], null);
r = await call('/api/records/recD4e5f6', { method: 'PUT', body: {} });
assert.equal(r.status, 400);
r = await call('/api/records/recD4e5f6', { method: 'PUT', body: { link: 'ftp://x' } });
assert.equal(r.status, 400);

// 图片代理与地点搜索
r = await call('/api/image/boxcnFAKEtoken123');
assert.equal(r.status, 200);
assert.equal(r.type, 'image/png');
r = await call('/api/geocode?q=伏见稻荷');
assert.equal(r.data.results[0].lat, 34.9671);

// 退出
r = await call('/api/logout', { method: 'POST' });
assert.equal(cookie, 'tp_session=');
r = await call('/api/data');
assert.equal(r.status, 401);

console.log('✅ 后端测试全部通过');
