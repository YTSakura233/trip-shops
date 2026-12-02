'use strict';

// 版本号：改版本只改这一行（第三位 = 功能更新，第四位 = 小修复）
const APP_VERSION = 'ZZ.27.2.0';

// ---------- 状态与小工具 ----------

// localStorage 在少数环境（隐私模式等）会抛错，包一层
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* 忽略 */ } },
};

const state = {
  meta: {},
  records: [],
  view: 'cards',
  q: '',
  type: '',
  area: '',
  sort: 'votes',
  me: store.get('tp_me') || '',
  map: null,
  markers: null,
  newRating: 0,
  picked: null,
  coverFile: null,
};

// 按关键词匹配类型（兼容“吃：正餐（早中晚餐）”这种长名字），越具体的放越前面
const TYPE_RULES = [
  ['烘焙', '🥐', '#d9893b'], ['零食', '🥐', '#d9893b'], ['小吃', '🥐', '#d9893b'],
  ['咖啡', '☕', '#8a6bd1'], ['正餐', '🍜', '#e8664a'], ['吃', '🍜', '#e8664a'],
  ['喝', '🍵', '#8a6bd1'], ['逛', '🛍️', '#e2a03f'], ['玩', '🎡', '#3e9bd6'],
  ['景', '⛩️', '#3f9a6d'], ['住', '🏨', '#6c7a89'],
];
const typeRule = (t) => TYPE_RULES.find(([k]) => String(t || '').includes(k));
// 标签上显示短名字：去掉较长的括号说明（“（烘焙、零食、小吃等）”），保留短的（“（已订）”）
const shortLabel = (t) => String(t || '').replace(/[（(][^（）()]{4,}[）)]/g, '').trim() || t;
const PALETTE = ['#f6d6cc', '#f3e3c4', '#d7e8d9', '#d5e3f0', '#e6dcf2', '#f1d9e4'];
const UNPLANNED = '未安排';

const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const emojiOf = (t) => typeRule(t)?.[1] || '📌';
const colorOf = (t) => typeRule(t)?.[2] || '#d6452b';
const hashColor = (s) => PALETTE[[...String(s)].reduce((a, c) => a + c.charCodeAt(0), 0) % PALETTE.length];

function toast(msg, ms = 2400) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (el.hidden = true), ms);
}

async function api(path, opts = {}) {
  const isForm = opts.body instanceof FormData;
  const res = await fetch(path, {
    credentials: 'same-origin',
    ...opts,
    headers: isForm ? {} : { 'Content-Type': 'application/json' },
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/api/login') {
    showLogin();
    throw new Error(data.error || '请先输入口令');
  }
  if (!res.ok) throw new Error(data.error || `请求失败（${res.status}）`);
  return data;
}

const imgUrl = (token) => `/api/image/${encodeURIComponent(token)}`;
const fire = (n) => [1, 2, 3, 4, 5].map((i) => `<span class="${i <= n ? '' : 'off'}">🔥</span>`).join('');

// ---------- 登录 ----------

function showLogin() {
  $('#app').hidden = true;
  $('#login').hidden = false;
  setTimeout(() => $('#login-password').focus(), 50);
}

$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.submitter || $('#login-form button');
  btn.disabled = true;
  $('#login-error').textContent = '';
  try {
    await api('/api/login', { method: 'POST', body: JSON.stringify({ password: $('#login-password').value }) });
    $('#login').hidden = true;
    await load();
  } catch (err) {
    $('#login-error').textContent = err.message;
  } finally {
    btn.disabled = false;
  }
});

// ---------- 数据 ----------

async function load(fresh = false) {
  const data = await api(`/api/data${fresh ? '?fresh=1' : ''}`);
  state.meta = data.meta || {};
  state.records = data.records || [];
  $('#login').hidden = true;
  $('#app').hidden = false;
  renderFilters();
  render();
}

function optionsOf(key) {
  const fromMeta = state.meta[key]?.options || [];
  const fromData = state.records.map((r) => r[key]).filter(Boolean);
  return [...new Set([...fromMeta, ...fromData])];
}

function filtered() {
  const q = state.q.trim().toLowerCase();
  const list = state.records.filter((r) => {
    if (state.type && r.type !== state.type) return false;
    if (state.area && r.area !== state.area) return false;
    if (q && ![r.name, r.reason, r.area, r.type, r.proposer, r.note, r.location?.address].join(' ').toLowerCase().includes(q)) return false;
    return true;
  });
  const by = {
    votes: (a, b) => b.voters.length - a.voters.length || b.rating - a.rating,
    rating: (a, b) => b.rating - a.rating || b.voters.length - a.voters.length,
    new: (a, b) => b.created - a.created,
  }[state.sort];
  return list.sort(by);
}

// ---------- 渲染 ----------

function renderFilters() {
  const types = optionsOf('type');
  $('#type-chips').innerHTML = ['', ...types]
    .map((t) => `<button class="chip ${state.type === t ? 'on' : ''}" data-type="${esc(t)}" title="${esc(t)}">${t ? `${emojiOf(t)} ${esc(shortLabel(t))}` : '全部'}</button>`)
    .join('');
  const areas = optionsOf('area');
  $('#area-filter').innerHTML = `<option value="">全部区域</option>${areas.map((a) => `<option ${state.area === a ? 'selected' : ''}>${esc(a)}</option>`).join('')}`;
  $('#area-list').innerHTML = areas.map((a) => `<option value="${esc(a)}">`).join('');
}

function render() {
  const n = state.records.length;
  const voters = new Set(state.records.flatMap((r) => r.voters));
  $('#summary').textContent = n ? `${n} 家店 · ${voters.size} 人参与投票` : '还没有店铺';
  $('#me-name').textContent = state.me || '设置名字';
  $('#version').textContent = $('#version-sub').textContent = `Ver. ${APP_VERSION}`;
  $('#toolbar').hidden = state.view === 'plan';
  if (state.view === 'cards') renderCards();
  if (state.view === 'map') renderMap();
  if (state.view === 'plan') renderPlan();
}

function coverHtml(r, cls = 'cover') {
  const img = r.cover[0]
    ? `<img src="${imgUrl(r.cover[0].token)}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'ph',textContent:'${emojiOf(r.type)}'}))">`
    : `<div class="ph" style="background:${hashColor(r.name)}">${emojiOf(r.type)}</div>`;
  const day = r.day && cls === 'cover' ? `<span class="day-badge">${esc(r.day)}</span>` : '';
  return `<div class="${cls}">${img}${day}</div>`;
}

function voteBtn(r) {
  const on = state.me && r.voters.includes(state.me);
  return `<button class="vote ${on ? 'on' : ''}" data-vote="${r.id}" title="${esc(r.voters.join('、') || '还没人投')}">${on ? '❤️' : '🤍'} 想去 <b>${r.voters.length}</b></button>`;
}

function renderCards() {
  const list = filtered();
  $('#cards-empty').hidden = list.length > 0;
  $('#cards-empty').innerHTML = state.records.length
    ? '<div class="empty-emoji">🔍</div><p>没有符合条件的店</p>'
    : '<div class="empty-emoji">🍙</div><p>还没有店铺，点右上角「＋ 加一家店」开始吧</p>';
  $('#cards').innerHTML = list
    .map((r) => {
      const tags = [
        r.type && [`${emojiOf(r.type)} ${shortLabel(r.type)}`, r.type, 'type'],
        r.area && [`📍 ${r.area}`, r.area, 'area'],
        r.source && [r.source, r.source, 'src'],
      ]
        .filter(Boolean)
        .map(([label, full, cls]) => `<span class="tag tag-${cls}" title="${esc(full)}">${esc(label)}</span>`)
        .join('');
      const by = [r.proposer && `${r.proposer} 提议`, r.budget && `人均 ${r.budget}`].filter(Boolean).join(' · ');
      return `<article class="card" data-open="${r.id}">
        ${coverHtml(r)}
        <div class="card-body">
          <div class="card-title"><h3>${esc(r.name)}</h3>${r.rating ? `<span class="fire">${fire(r.rating)}</span>` : ''}</div>
          ${tags ? `<div class="tags">${tags}</div>` : ''}
          ${r.reason ? `<p class="reason">${esc(r.reason)}</p>` : ''}
          <div class="card-foot"><span class="by" title="${esc(by)}">${esc(by)}</span>${voteBtn(r)}</div>
        </div>
      </article>`;
    })
    .join('');
}

function renderMap() {
  if (!window.L) {
    $('#map').innerHTML = '<div class="empty">地图组件加载失败，请检查网络后刷新。</div>';
    return;
  }
  if (!state.map) {
    state.map = L.map('map', { zoomControl: true }).setView([34.99, 135.76], 11);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(state.map);
    state.markers = L.layerGroup().addTo(state.map);
  }
  state.markers.clearLayers();
  const list = filtered().filter((r) => r.location);
  $('#map-hint').hidden = list.length > 0;
  const bounds = [];
  for (const r of list) {
    const icon = L.divIcon({
      className: '',
      html: `<div class="pin" style="background:${colorOf(r.type)}"><span>${emojiOf(r.type)}</span></div>`,
      iconSize: [38, 38],
      iconAnchor: [6, 38],
      popupAnchor: [13, -36],
    });
    const m = L.marker([r.location.lat, r.location.lng], { icon }).addTo(state.markers);
    m.bindPopup(
      `<div class="pop"><h4>${esc(r.name)}</h4><p>${esc([r.type, r.area, `${r.voters.length} 人想去`].filter(Boolean).join(' · '))}</p><button data-open="${r.id}">看详情</button></div>`,
    );
    bounds.push([r.location.lat, r.location.lng]);
  }
  setTimeout(() => {
    state.map.invalidateSize();
    if (bounds.length) state.map.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
  }, 50);
}

function renderPlan() {
  const days = [...optionsOf('day').filter((d) => d !== '待定'), '待定', UNPLANNED].filter((d, i, a) => a.indexOf(d) === i);
  const groups = Object.fromEntries(days.map((d) => [d, []]));
  for (const r of state.records) (groups[r.day] || groups[UNPLANNED]).push(r);
  $('#plan').innerHTML = days
    .map(
      (d) => `<div class="col" data-day="${esc(d)}">
        <h3>${esc(d)} <small>${groups[d].length} 家</small></h3>
        ${groups[d]
          .sort((a, b) => b.voters.length - a.voters.length)
          .map(
            (r) => `<div class="mini" draggable="true" data-id="${r.id}" data-open="${r.id}">
              <span class="mini-emoji">${emojiOf(r.type)}</span>
              <div><b>${esc(r.name)}</b><small>${esc([r.area, `❤️ ${r.voters.length}`].filter(Boolean).join(' · '))}</small></div>
            </div>`,
          )
          .join('')}
      </div>`,
    )
    .join('');
}

// ---------- 详情 ----------

function openDetail(id) {
  const r = state.records.find((x) => x.id === id);
  if (!r) return;
  const rows = [
    ['类型', r.type && `${emojiOf(r.type)} ${r.type}`],
    ['区域', r.area],
    ['推荐指数', r.rating ? `<span class="fire">${fire(r.rating)}</span>` : ''],
    ['推荐理由', r.reason && esc(r.reason).replace(/\n/g, '<br>')],
    ['提议人', r.proposer],
    ['人均预算', r.budget],
    ['营业时间', r.hours],
    ['要预约吗', r.reserve],
    ['位置', r.location && (r.location.name || r.location.address)],
    ['来源', r.source],
    ['备注', r.note && esc(r.note).replace(/\n/g, '<br>')],
  ].filter(([, v]) => v);
  const raw = new Set(['推荐指数', '推荐理由', '备注']);
  const dayOptions = [...optionsOf('day')];
  const mapsUrl = r.location
    ? `https://www.google.com/maps/search/?api=1&query=${r.location.lat},${r.location.lng}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(r.name + ' ' + (r.area || ''))}`;

  $('#detail-body').innerHTML = `
    ${coverHtml(r, 'detail-cover')}
    <div class="detail-main">
      <h2>${esc(r.name)}</h2>
      <dl class="kv">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${raw.has(k) ? v : esc(v)}</dd>`).join('')}</dl>
      <div>
        <span class="label-text">想去的人（${r.voters.length}）</span>
        <div class="voters">${r.voters.map((v) => `<span class="avatar">${esc(v)}</span>`).join('') || '<span class="muted">还没人投</span>'}</div>
      </div>
      <label class="label-text">排进行程
        <select id="detail-day" data-id="${r.id}" style="margin-left:8px;border:1px solid var(--line);border-radius:8px;padding:6px 10px;background:#fff">
          <option value="">未安排</option>
          ${dayOptions.map((d) => `<option ${d === r.day ? 'selected' : ''}>${esc(d)}</option>`).join('')}
        </select>
      </label>
      <div class="detail-actions">
        ${voteBtn(r)}
        ${r.link ? `<a class="btn" href="${esc(r.link.url)}" target="_blank" rel="noopener noreferrer">打开原帖 ↗</a>` : ''}
        <a class="btn" href="${esc(mapsUrl)}" target="_blank" rel="noopener noreferrer">Google 地图 ↗</a>
        ${r.location ? `<button class="btn" data-locate="${r.id}">在地图上看</button>` : ''}
        <button class="btn" data-edit="${r.id}">✏️ 编辑</button>
      </div>
    </div>`;
  if (!$('#detail').open) $('#detail').showModal();
}

// ---------- 投票 / 行程 ----------

function askName() {
  return new Promise((resolve) => {
    $('#me-input').value = state.me;
    $('#me').showModal();
    const done = () => resolve(state.me);
    $('#me').addEventListener('close', done, { once: true });
  });
}

$('#me-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = $('#me-input').value.trim().replace(/[、,，\s]/g, '');
  if (!v) return;
  state.me = v;
  store.set('tp_me', v);
  $('#me').close();
  render();
});

async function vote(id) {
  if (!state.me) await askName();
  if (!state.me) return;
  const r = state.records.find((x) => x.id === id);
  const before = [...r.voters];
  const had = r.voters.includes(state.me);
  r.voters = had ? r.voters.filter((v) => v !== state.me) : [...r.voters, state.me];
  refreshAfterChange(id);
  try {
    const res = await api(`/api/records/${id}/vote`, { method: 'POST', body: JSON.stringify({ name: state.me }) });
    r.voters = res.voters;
    refreshAfterChange(id);
  } catch (err) {
    r.voters = before;
    refreshAfterChange(id);
    toast(err.message);
  }
}

async function moveToDay(id, day) {
  const r = state.records.find((x) => x.id === id);
  if (!r) return;
  const target = day === UNPLANNED ? '' : day;
  if (r.day === target) return;
  const before = r.day;
  r.day = target;
  refreshAfterChange(id);
  try {
    await api(`/api/records/${id}/day`, { method: 'POST', body: JSON.stringify({ day: target }) });
    toast(target ? `已排进 ${target}` : '已移出行程');
  } catch (err) {
    r.day = before;
    refreshAfterChange(id);
    toast(err.message);
  }
}

function refreshAfterChange(id) {
  render();
  if ($('#detail').open && $('#detail-day')?.dataset.id === id) openDetail(id);
}

// ---------- 加店 ----------

function fillSelect(sel, key, fallback, emptyLabel) {
  const opts = optionsOf(key);
  const list = opts.length ? opts : fallback;
  sel.innerHTML = `<option value="">${emptyLabel}</option>${list.map((o) => `<option>${esc(o)}</option>`).join('')}`;
}

function renderFirePicker() {
  $('#fire-picker').innerHTML = [1, 2, 3, 4, 5]
    .map((i) => `<button type="button" data-fire="${i}" class="${i <= state.newRating ? '' : 'off'}">🔥</button>`)
    .join('');
}

// 选项里没有当前值时补上（比如飞书里手动填过的选项）
function setSelect(sel, value) {
  if (value && ![...sel.options].some((o) => o.value === value)) sel.add(new Option(value, value));
  sel.value = value || '';
}

function showPicked(place) {
  $('#geo-picked').hidden = !place;
  $('#geo-picked-text').textContent = place ? `📍 ${[place.name, place.address].filter(Boolean).join(' — ')}` : '';
}

function showCover(url) {
  $('#cover-preview').style.backgroundImage = url ? `url("${url}")` : '';
  $('#cover-preview').textContent = url ? '' : '📷 选一张图';
  $('#cover-remove').hidden = !url;
}

// 新建（r 为空）或编辑已有的店
async function openForm(r = null) {
  if (!r && !state.me) await askName();
  const f = $('#add-form');
  f.reset();
  state.editing = r;
  fillSelect(f.type, 'type', ['吃', '喝', '逛', '玩', '景点', '住'], '选择类型');
  fillSelect(f.source, 'source', ['小红书', '抖音', 'B站', 'YouTube', 'X', 'Instagram', '其他'], '选择来源');
  fillSelect(f.reserve, 'reserve', ['是', '否', '不确定'], '不确定');
  state.newRating = r?.rating || 0;
  state.picked = r?.location || null;
  state.locationCleared = false;
  state.coverFile = null;
  state.removeCover = false;
  if (r) {
    f.name.value = r.name;
    setSelect(f.type, r.type);
    f.area.value = r.area;
    setSelect(f.source, r.source);
    f.budget.value = r.budget;
    f.link.value = r.link?.url || '';
    f.reason.value = r.reason;
    f.hours.value = r.hours;
    setSelect(f.reserve, r.reserve);
    f.note.value = r.note;
  }
  $('#form-title').textContent = r ? `编辑「${r.name}」` : '加一家店';
  $('#add-submit').textContent = r ? '保存修改' : '提交';
  renderFirePicker();
  $('#geo-results').innerHTML = '';
  showPicked(state.picked);
  showCover(r?.cover[0] ? imgUrl(r.cover[0].token) : '');
  $('#add-error').textContent = '';
  $('#add').showModal();
}

const openAdd = () => openForm();

async function searchPlace() {
  const q = $('#geo-q').value.trim() || $('#add-form').name.value.trim();
  if (!q) return;
  $('#geo-results').innerHTML = '<span class="muted">搜索中…</span>';
  try {
    const { results } = await api(`/api/geocode?q=${encodeURIComponent(q)}`);
    state.geoResults = results;
    $('#geo-results').innerHTML = results.length
      ? results.map((p, i) => `<button type="button" data-geo="${i}">${esc(p.name)}<small>${esc(p.address)}</small></button>`).join('')
      : '<span class="muted">没搜到，换个写法试试（日文店名或地址更容易搜到）</span>';
  } catch (err) {
    $('#geo-results').innerHTML = `<span class="error">${esc(err.message)}</span>`;
  }
}

$('#add-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const btn = $('#add-submit');
  const editing = state.editing;
  const label = editing ? '保存修改' : '提交';
  btn.disabled = true;
  $('#add-error').textContent = '';
  try {
    let coverToken = '';
    if (state.coverFile) {
      btn.textContent = '上传图片…';
      const fd = new FormData();
      fd.append('file', state.coverFile);
      coverToken = (await api('/api/upload', { method: 'POST', body: fd })).token;
    }
    btn.textContent = editing ? '保存中…' : '提交中…';
    const body = {
      name: f.name.value,
      type: f.type.value,
      area: f.area.value,
      source: f.source.value,
      budget: f.budget.value,
      link: f.link.value,
      reason: f.reason.value,
      hours: f.hours.value,
      reserve: f.reserve.value,
      note: f.note.value,
      rating: state.newRating,
      coverToken: coverToken || undefined,
    };
    if (state.picked) body.location = { lat: state.picked.lat, lng: state.picked.lng };
    else if (editing && state.locationCleared) body.location = null;

    if (editing) {
      if (!coverToken && state.removeCover) body.removeCover = true;
      await api(`/api/records/${editing.id}`, { method: 'PUT', body: JSON.stringify(body) });
      $('#add').close();
      toast('已保存 ✅');
      await load(true);
      if ($('#detail').open) openDetail(editing.id);
    } else {
      body.proposer = state.me;
      await api('/api/records', { method: 'POST', body: JSON.stringify(body) });
      $('#add').close();
      toast(`已加入「${body.name}」🎉`);
      await load(true);
    }
  } catch (err) {
    $('#add-error').textContent = err.message;
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
});

// ---------- 事件 ----------

document.addEventListener('click', (e) => {
  const t = e.target;
  const voteEl = t.closest('[data-vote]');
  if (voteEl) {
    e.stopPropagation();
    vote(voteEl.dataset.vote);
    return;
  }
  const editBtn = t.closest('[data-edit]');
  if (editBtn) {
    openForm(state.records.find((x) => x.id === editBtn.dataset.edit));
    return;
  }
  const locate = t.closest('[data-locate]');
  if (locate) {
    $('#detail').close();
    switchView('map');
    const r = state.records.find((x) => x.id === locate.dataset.locate);
    setTimeout(() => state.map?.setView([r.location.lat, r.location.lng], 16), 120);
    return;
  }
  const open = t.closest('[data-open]');
  if (open) {
    openDetail(open.dataset.open);
    return;
  }
  if (t.closest('[data-close]')) {
    t.closest('dialog')?.close();
    return;
  }
  const chip = t.closest('[data-type]');
  if (chip) {
    state.type = chip.dataset.type;
    renderFilters();
    render();
    return;
  }
  const fireBtn = t.closest('[data-fire]');
  if (fireBtn) {
    const n = Number(fireBtn.dataset.fire);
    state.newRating = state.newRating === n ? 0 : n;
    renderFirePicker();
    return;
  }
  const geo = t.closest('[data-geo]');
  if (geo) {
    state.picked = state.geoResults[Number(geo.dataset.geo)];
    state.locationCleared = false;
    $('#geo-results').innerHTML = '';
    showPicked(state.picked);
  }
});

// 点弹窗外面的遮罩关闭
for (const d of $$('dialog')) {
  d.addEventListener('click', (e) => {
    if (e.target === d && d.id !== 'me') d.close();
  });
}

document.addEventListener('change', (e) => {
  if (e.target.id === 'detail-day') moveToDay(e.target.dataset.id, e.target.value || UNPLANNED);
});

function switchView(view) {
  state.view = view;
  for (const b of $$('.tab')) b.classList.toggle('active', b.dataset.view === view);
  for (const v of ['cards', 'map', 'plan']) $(`#view-${v}`).hidden = v !== view;
  render();
}

for (const b of $$('.tab')) b.addEventListener('click', () => switchView(b.dataset.view));
$('#search').addEventListener('input', (e) => { state.q = e.target.value; render(); });
$('#area-filter').addEventListener('change', (e) => { state.area = e.target.value; render(); });
$('#sort').addEventListener('change', (e) => { state.sort = e.target.value; render(); });
$('#add-btn').addEventListener('click', openAdd);
$('#me-btn').addEventListener('click', askName);
$('#geo-btn').addEventListener('click', searchPlace);
$('#geo-q').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); searchPlace(); } });
$('#refresh-btn').addEventListener('click', async () => {
  try { await load(true); toast('已刷新'); } catch (err) { toast(err.message); }
});
$('#cover-input').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  if (file.size > 10 * 1024 * 1024) { toast('图片太大了，请小于 10MB'); return; }
  state.coverFile = file;
  state.removeCover = false;
  showCover(URL.createObjectURL(file));
});
$('#cover-remove').addEventListener('click', () => {
  state.coverFile = null;
  state.removeCover = true;
  $('#cover-input').value = '';
  showCover('');
});
$('#geo-clear').addEventListener('click', () => {
  state.picked = null;
  state.locationCleared = true;
  showPicked(null);
});

// 行程看板拖拽
const planEl = $('#plan');
planEl.addEventListener('dragstart', (e) => {
  const card = e.target.closest('.mini');
  if (!card) return;
  e.dataTransfer.setData('text/plain', card.dataset.id);
  card.classList.add('dragging');
});
planEl.addEventListener('dragend', (e) => e.target.closest('.mini')?.classList.remove('dragging'));
planEl.addEventListener('dragover', (e) => {
  const col = e.target.closest('.col');
  if (!col) return;
  e.preventDefault();
  $$('.col.over').forEach((c) => c !== col && c.classList.remove('over'));
  col.classList.add('over');
});
planEl.addEventListener('dragleave', (e) => {
  const col = e.target.closest('.col');
  if (col && !col.contains(e.relatedTarget)) col.classList.remove('over');
});
planEl.addEventListener('drop', (e) => {
  const col = e.target.closest('.col');
  if (!col) return;
  e.preventDefault();
  col.classList.remove('over');
  moveToDay(e.dataTransfer.getData('text/plain'), col.dataset.day);
});

// 页面重新可见时自动拉一次最新数据
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !$('#app').hidden) load().catch(() => {});
});

load().catch((err) => {
  if (!$('#login').hidden) return;
  document.body.insertAdjacentHTML('afterbegin', `<p class="error" style="padding:16px">${esc(err.message)}</p>`);
});
