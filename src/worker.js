// 旅行店铺提议 —— Cloudflare Worker 后端
// 负责：口令登录、读写飞书多维表格、图片上传/代理、地点搜索。
// 飞书的 App Secret 只保存在这里（Cloudflare Secret），不会发到浏览器。

const FEISHU = 'https://open.feishu.cn/open-apis';
const COOKIE = 'tp_session';
const SESSION_DAYS = 30;
const VOTERS_FIELD = '想去的人';

// 页面字段 → 飞书表格里的列名（按顺序匹配，兼容改过名的列）
const FIELD_CANDIDATES = {
  name: ['店名'],
  cover: ['封面图'],
  rating: ['推荐指数'],
  type: ['类型'],
  area: ['区域'],
  source: ['来源平台'],
  link: ['链接'],
  reason: ['推荐理由'],
  proposer: ['提议人'],
  budget: ['预算(人均)', '预算（人均）', '预算'],
  hours: ['营业时间|休息日', '营业时间/休息日', '营业时间'],
  reserve: ['是否需要预约'],
  day: ['行程安排', '安排在第几天'],
  note: ['备注'],
  location: ['位置'],
  voters: [VOTERS_FIELD],
};

// ---------- 小工具 ----------

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  });

const str = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function b64url(buf) {
  let s = '';
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function hmac(secret, message) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return b64url(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message)));
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function getCookie(request, name) {
  const header = request.headers.get('Cookie') || '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}

function checkConfig(env) {
  const need = ['FEISHU_APP_ID', 'FEISHU_APP_SECRET', 'FEISHU_APP_TOKEN', 'FEISHU_TABLE_ID', 'SITE_PASSWORD', 'SESSION_SECRET'];
  const missing = need.filter((k) => !env[k]);
  if (missing.length) throw new HttpError(500, `服务器还没配置好，缺少：${missing.join('、')}`);
}

// ---------- 口令登录 ----------

async function makeSession(env) {
  const exp = Date.now() + SESSION_DAYS * 864e5;
  return `${exp}.${await hmac(env.SESSION_SECRET, `session:${exp}`)}`;
}

async function isAuthed(request, env) {
  const value = getCookie(request, COOKIE);
  if (!value) return false;
  const [exp, sig] = value.split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return safeEqual(sig, await hmac(env.SESSION_SECRET, `session:${exp}`));
}

function sessionCookie(value, maxAge) {
  return `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

async function login(request, env) {
  const body = await request.json().catch(() => ({}));
  const given = await hmac(env.SESSION_SECRET, `pw:${str(body.password, 200)}`);
  const real = await hmac(env.SESSION_SECRET, `pw:${env.SITE_PASSWORD}`);
  if (!safeEqual(given, real)) {
    await sleep(800); // 放慢暴力猜口令
    throw new HttpError(401, '口令不对');
  }
  return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(await makeSession(env), SESSION_DAYS * 86400) });
}

// ---------- 飞书 API ----------

let tokenCache = { value: null, exp: 0 };
let fieldCache = { value: null, at: 0 };
let recordCache = { value: null, at: 0 };

async function tenantToken(env) {
  const now = Date.now();
  if (tokenCache.value && tokenCache.exp - now > 5 * 60e3) return tokenCache.value;
  const r = await fetch(`${FEISHU}/auth/v3/tenant_access_token/internal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ app_id: env.FEISHU_APP_ID, app_secret: env.FEISHU_APP_SECRET }),
  });
  const j = await r.json().catch(() => ({}));
  if (j.code !== 0) throw new HttpError(502, `拿不到飞书访问凭证（${j.code ?? r.status}）：${j.msg || '请检查 App ID / App Secret'}`);
  tokenCache = { value: j.tenant_access_token, exp: now + (j.expire || 7200) * 1000 };
  return tokenCache.value;
}

async function feishu(env, path, { method = 'GET', body, query } = {}) {
  const url = new URL(FEISHU + path);
  for (const [k, v] of Object.entries(query || {})) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
  const r = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${await tenantToken(env)}`, 'Content-Type': 'application/json; charset=utf-8' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({ code: -1, msg: `HTTP ${r.status}` }));
  if (j.code !== 0) {
    const hint = j.code === 91403 || j.code === 1254302 ? '（应用可能还没被添加为这张表的协作者）' : '';
    throw new HttpError(502, `飞书接口出错 ${j.code}：${j.msg}${hint}`);
  }
  return j.data || {};
}

const tablePath = (env) => `/bitable/v1/apps/${env.FEISHU_APP_TOKEN}/tables/${env.FEISHU_TABLE_ID}`;

async function getFields(env, { force = false, created = false } = {}) {
  if (!force && fieldCache.value && Date.now() - fieldCache.at < 5 * 60e3) return fieldCache.value;
  const items = [];
  let page_token;
  do {
    const d = await feishu(env, `${tablePath(env)}/fields`, { query: { page_size: 100, page_token } });
    items.push(...(d.items || []));
    page_token = d.has_more ? d.page_token : null;
  } while (page_token);

  // 第一次运行时自动在飞书里加一列“想去的人”，用来记录投票
  if (!created && !items.some((f) => f.field_name === VOTERS_FIELD)) {
    await feishu(env, `${tablePath(env)}/fields`, { method: 'POST', body: { field_name: VOTERS_FIELD, type: 1 } });
    return getFields(env, { force: true, created: true });
  }

  const map = {};
  for (const [key, names] of Object.entries(FIELD_CANDIDATES)) {
    const f = names.map((n) => items.find((it) => it.field_name === n)).find(Boolean);
    if (f) map[key] = f;
  }
  fieldCache = { value: map, at: Date.now() };
  return map;
}

function fieldMeta(map) {
  const meta = {};
  for (const [key, f] of Object.entries(map)) {
    meta[key] = {
      name: f.field_name,
      type: f.type,
      options: (f.property?.options || []).map((o) => o.name),
    };
  }
  return meta;
}

// ---------- 把飞书返回的各种格式整理成简单的 JSON ----------

function toText(v) {
  if (v === undefined || v === null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) {
    if (v.every((x) => typeof x === 'string')) return v.join('、');
    return v.map((x) => (typeof x === 'string' ? x : x?.text ?? x?.name ?? x?.link ?? '')).join('');
  }
  if (typeof v === 'object') return v.text ?? v.name ?? v.link ?? (Array.isArray(v.value) ? toText(v.value) : '');
  return '';
}

function toLink(v) {
  if (!v) return null;
  if (typeof v === 'string') return /^https?:\/\//i.test(v.trim()) ? { url: v.trim(), text: v.trim() } : null;
  if (Array.isArray(v)) {
    const seg = v.find((x) => x && typeof x === 'object' && x.link);
    if (seg) return { url: seg.link, text: seg.text || seg.link };
    return toLink(toText(v));
  }
  if (typeof v === 'object' && v.link) return { url: v.link, text: v.text || v.link };
  return null;
}

function toLocation(v) {
  if (Array.isArray(v)) v = v[0];
  if (!v || typeof v !== 'object' || typeof v.location !== 'string') return null;
  const [lng, lat] = v.location.split(',').map(Number);
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
  return { lng, lat, name: v.name || '', address: v.full_address || v.address || '' };
}

function toAttachments(v) {
  if (!Array.isArray(v)) return [];
  return v
    .filter((a) => a && a.file_token && (!a.type || String(a.type).startsWith('image')))
    .map((a) => ({ token: a.file_token, name: a.name || '' }));
}

const splitNames = (s) => [...new Set(String(s || '').split(/[、,，\s]+/).map((x) => x.trim()).filter(Boolean))];

function normalize(item, map) {
  const raw = (key) => (map[key] ? item.fields?.[map[key].field_name] : undefined);
  const rating = Number(toText(raw('rating')));
  return {
    id: item.record_id,
    name: toText(raw('name')),
    cover: toAttachments(raw('cover')),
    rating: Number.isFinite(rating) ? rating : 0,
    type: toText(raw('type')),
    area: toText(raw('area')),
    source: toText(raw('source')),
    link: toLink(raw('link')),
    reason: toText(raw('reason')),
    proposer: toText(raw('proposer')),
    budget: toText(raw('budget')),
    hours: toText(raw('hours')),
    reserve: toText(raw('reserve')),
    day: toText(raw('day')),
    note: toText(raw('note')),
    location: toLocation(raw('location')),
    voters: splitNames(toText(raw('voters'))),
    created: item.created_time || 0,
  };
}

async function getRecords(env, force = false) {
  if (!force && recordCache.value && Date.now() - recordCache.at < 15e3) return recordCache.value;
  const map = await getFields(env);
  const items = [];
  let page_token;
  do {
    const d = await feishu(env, `${tablePath(env)}/records/search`, {
      method: 'POST',
      query: { page_size: 500, page_token },
      body: { automatic_fields: true },
    });
    items.push(...(d.items || []));
    page_token = d.has_more ? d.page_token : null;
  } while (page_token);
  const value = { meta: fieldMeta(map), records: items.map((it) => normalize(it, map)).filter((r) => r.name) };
  recordCache = { value, at: Date.now() };
  return value;
}

const forgetRecords = () => (recordCache = { value: null, at: 0 });

function checkRecordId(id) {
  if (!/^rec[A-Za-z0-9]{3,40}$/.test(id)) throw new HttpError(400, '记录 ID 不对');
}

// ---------- 写入 ----------

// 把网页表单整理成飞书字段。
// mode = 'create'：空值直接跳过；mode = 'update'：只处理表单里带了的字段，空值会清空飞书里的内容。
function buildFields(body, map, mode) {
  const fields = {};
  const isUpdate = mode === 'update';
  const has = (k) => !isUpdate || Object.prototype.hasOwnProperty.call(body, k);
  const put = (key, value) => {
    if (!map[key]) return;
    if (value === undefined || value === null || value === '') {
      if (isUpdate) fields[map[key].field_name] = null;
      return;
    }
    fields[map[key].field_name] = value;
  };

  const name = str(body.name, 80);
  if (has('name')) {
    if (!name) throw new HttpError(400, '店名必须填');
    put('name', name);
  }
  for (const [key, max] of [['type', 30], ['area', 40], ['source', 30], ['reason', 1000], ['budget', 40], ['hours', 120], ['reserve', 10], ['day', 30], ['note', 1000]]) {
    if (has(key)) put(key, str(body[key], max));
  }
  if (has('proposer')) put('proposer', str(body.proposer, 30).replace(/[、,，]/g, ''));

  if (has('link')) {
    const link = str(body.link, 2000);
    if (link && !/^https?:\/\//i.test(link)) throw new HttpError(400, '链接要以 http:// 或 https:// 开头');
    put('link', link ? (map.link?.type === 15 ? { text: str(body.linkText, 100) || link, link } : link) : '');
  }

  if (has('rating')) {
    const rating = Math.round(Number(body.rating));
    put('rating', rating >= 1 && rating <= 5 ? rating : '');
  }

  // 位置：传了坐标就更新；编辑时传 null 表示清除；不传则不动
  if (has('location')) {
    const lng = Number(body.location?.lng);
    const lat = Number(body.location?.lat);
    if (Number.isFinite(lng) && Number.isFinite(lat) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      put('location', `${lng.toFixed(6)},${lat.toFixed(6)}`); // 飞书地理位置字段：“经度,纬度”
    } else if (isUpdate && body.location === null) {
      put('location', '');
    }
  }

  // 封面：传了新图片就替换；编辑时 removeCover 表示删掉；都没有则不动
  const cover = str(body.coverToken, 100);
  if (cover) {
    if (!/^[A-Za-z0-9_-]{8,100}$/.test(cover)) throw new HttpError(400, '图片标识不对');
    put('cover', [{ file_token: cover }]);
  } else if (isUpdate && body.removeCover === true) {
    put('cover', '');
  }
  return fields;
}

async function createRecord(request, env) {
  const body = await request.json().catch(() => ({}));
  const map = await getFields(env);
  const fields = buildFields(body, map, 'create');
  const proposer = str(body.proposer, 30).replace(/[、,，]/g, '');
  if (proposer && map.voters) fields[map.voters.field_name] = proposer; // 提议的人默认算一票“想去”
  const d = await feishu(env, `${tablePath(env)}/records`, { method: 'POST', body: { fields } });
  forgetRecords();
  return json({ ok: true, id: d.record?.record_id });
}

async function updateRecord(request, env, id) {
  checkRecordId(id);
  const body = await request.json().catch(() => ({}));
  const map = await getFields(env);
  const fields = buildFields(body, map, 'update');
  if (!Object.keys(fields).length) throw new HttpError(400, '没有要修改的内容');
  await feishu(env, `${tablePath(env)}/records/${id}`, { method: 'PUT', body: { fields } });
  forgetRecords();
  return json({ ok: true, id });
}

async function toggleVote(request, env, id) {
  checkRecordId(id);
  const body = await request.json().catch(() => ({}));
  const who = str(body.name, 20).replace(/[、,，\s]/g, '');
  if (!who) throw new HttpError(400, '先告诉我你是谁');
  const map = await getFields(env);
  const field = map.voters.field_name;
  const d = await feishu(env, `${tablePath(env)}/records/${id}`);
  const voters = splitNames(toText(d.record?.fields?.[field]));
  const had = voters.includes(who);
  const next = had ? voters.filter((v) => v !== who) : [...voters, who];
  await feishu(env, `${tablePath(env)}/records/${id}`, {
    method: 'PUT',
    body: { fields: { [field]: next.length ? next.join('、') : null } },
  });
  forgetRecords();
  return json({ ok: true, voters: next, voted: !had });
}

async function setDay(request, env, id) {
  checkRecordId(id);
  const body = await request.json().catch(() => ({}));
  const map = await getFields(env);
  if (!map.day) throw new HttpError(400, '表格里没有“行程安排”这一列');
  const day = str(body.day, 30);
  const options = (map.day.property?.options || []).map((o) => o.name);
  if (day && options.length && !options.includes(day)) throw new HttpError(400, `没有“${day}”这个选项`);
  await feishu(env, `${tablePath(env)}/records/${id}`, {
    method: 'PUT',
    body: { fields: { [map.day.field_name]: day || null } },
  });
  forgetRecords();
  return json({ ok: true, day });
}

// ---------- 图片 ----------

async function uploadImage(request, env) {
  const form = await request.formData().catch(() => null);
  const file = form?.get('file');
  if (!file || typeof file === 'string') throw new HttpError(400, '没有收到图片');
  if (!/^image\/(jpeg|png|webp|gif|heic|heif)$/.test(file.type)) throw new HttpError(415, '只能上传图片（jpg / png / webp / gif）');
  if (file.size > 10 * 1024 * 1024) throw new HttpError(413, '图片太大了，请小于 10MB');

  const ext = file.type.split('/')[1].replace('jpeg', 'jpg');
  const fileName = `cover-${Date.now()}.${ext}`;
  const fd = new FormData();
  fd.append('file_name', fileName);
  fd.append('parent_type', 'bitable_image');
  fd.append('parent_node', env.FEISHU_APP_TOKEN);
  fd.append('size', String(file.size));
  fd.append('file', file, fileName);

  const r = await fetch(`${FEISHU}/drive/v1/medias/upload_all`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await tenantToken(env)}` },
    body: fd,
  });
  const j = await r.json().catch(() => ({}));
  if (j.code !== 0) throw new HttpError(502, `图片上传到飞书失败 ${j.code ?? r.status}：${j.msg || ''}`);
  return json({ ok: true, token: j.data.file_token });
}

async function proxyImage(env, token) {
  if (!/^[A-Za-z0-9_-]{8,100}$/.test(token)) throw new HttpError(400, '图片标识不对');
  const r = await fetch(`${FEISHU}/drive/v1/medias/${token}/download`, {
    headers: { Authorization: `Bearer ${await tenantToken(env)}` },
  });
  if (!r.ok) throw new HttpError(r.status === 404 ? 404 : 502, '图片加载失败');
  return new Response(r.body, {
    headers: {
      'Content-Type': r.headers.get('Content-Type') || 'image/jpeg',
      'Cache-Control': 'private, max-age=604800',
    },
  });
}

// ---------- 地点搜索（OpenStreetMap Nominatim） ----------

async function geocode(url) {
  const q = str(url.searchParams.get('q'), 120);
  if (!q) return json({ results: [] });
  const api = new URL('https://nominatim.openstreetmap.org/search');
  api.searchParams.set('format', 'jsonv2');
  api.searchParams.set('q', q);
  api.searchParams.set('limit', '6');
  api.searchParams.set('accept-language', 'zh,ja,en');
  const r = await fetch(api, { headers: { 'User-Agent': 'trip-shops-site/1.0 (personal travel planner)' } });
  if (!r.ok) throw new HttpError(502, '地点搜索暂时不可用');
  const list = await r.json();
  return json({
    results: list.map((p) => ({
      name: p.name || p.display_name.split(',')[0],
      address: p.display_name,
      lat: Number(p.lat),
      lng: Number(p.lon),
    })),
  });
}

// ---------- 路由 ----------

async function handleApi(request, env, url) {
  checkConfig(env);
  const { pathname } = url;
  const method = request.method;

  // 写操作只接受本站页面发起的请求
  if (method !== 'GET') {
    const origin = request.headers.get('Origin');
    if (origin && origin !== url.origin) throw new HttpError(403, '不允许跨站请求');
  }

  if (pathname === '/api/login' && method === 'POST') return login(request, env);
  if (pathname === '/api/logout' && method === 'POST') return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', 0) });

  if (!(await isAuthed(request, env))) throw new HttpError(401, '请先输入口令');

  if (pathname === '/api/data' && method === 'GET') return json(await getRecords(env, url.searchParams.has('fresh')));
  if (pathname === '/api/records' && method === 'POST') return createRecord(request, env);
  if (pathname === '/api/upload' && method === 'POST') return uploadImage(request, env);
  if (pathname === '/api/geocode' && method === 'GET') return geocode(url);

  let m;
  if ((m = pathname.match(/^\/api\/records\/([^/]+)$/)) && method === 'PUT') return updateRecord(request, env, m[1]);
  if ((m = pathname.match(/^\/api\/records\/([^/]+)\/vote$/)) && method === 'POST') return toggleVote(request, env, m[1]);
  if ((m = pathname.match(/^\/api\/records\/([^/]+)\/day$/)) && method === 'POST') return setDay(request, env, m[1]);
  if ((m = pathname.match(/^\/api\/image\/([^/]+)$/)) && method === 'GET') return proxyImage(env, m[1]);

  throw new HttpError(404, '没有这个接口');
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        return await handleApi(request, env, url);
      } catch (err) {
        const status = err instanceof HttpError ? err.status : 500;
        if (status >= 500) console.error(err);
        return json({ error: err instanceof HttpError ? err.message : '服务器出错了' }, status);
      }
    }
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return serveEmbedded(url);
  },
};

// 单文件版本（在 Cloudflare 网页后台直接粘贴代码时）把页面文件内嵌在 globalThis.EMBEDDED_ASSETS 里
function serveEmbedded(url) {
  const files = globalThis.EMBEDDED_ASSETS || {};
  const path = url.pathname === '/' ? '/index.html' : url.pathname;
  const file = files[path];
  if (!file) return new Response('Not found', { status: 404 });
  return new Response(file.body, {
    headers: { 'Content-Type': file.type, 'Cache-Control': path === '/index.html' ? 'no-cache' : 'public, max-age=300' },
  });
}

// 供本地测试使用
export const _internal = { normalize, toText, toLink, toLocation, splitNames };
