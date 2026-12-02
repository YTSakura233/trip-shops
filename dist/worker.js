// 自动生成：node scripts/bundle.mjs —— 不要手改，改 src/ 和 public/ 后重新生成
globalThis.EMBEDDED_ASSETS = {"/app.js":{"type":"text/javascript; charset=utf-8","body":"'use strict';\n\n// 版本号：改版本只改这一行（第三位 = 功能更新，第四位 = 小修复）\nconst APP_VERSION = 'ZZ.27.2.0';\n\n// ---------- 状态与小工具 ----------\n\n// localStorage 在少数环境（隐私模式等）会抛错，包一层\nconst store = {\n  get(k) { try { return localStorage.getItem(k); } catch { return null; } },\n  set(k, v) { try { localStorage.setItem(k, v); } catch { /* 忽略 */ } },\n};\n\nconst state = {\n  meta: {},\n  records: [],\n  view: 'cards',\n  q: '',\n  type: '',\n  area: '',\n  sort: 'votes',\n  me: store.get('tp_me') || '',\n  map: null,\n  markers: null,\n  newRating: 0,\n  picked: null,\n  coverFile: null,\n};\n\n// 按关键词匹配类型（兼容“吃：正餐（早中晚餐）”这种长名字），越具体的放越前面\nconst TYPE_RULES = [\n  ['烘焙', '🥐', '#d9893b'], ['零食', '🥐', '#d9893b'], ['小吃', '🥐', '#d9893b'],\n  ['咖啡', '☕', '#8a6bd1'], ['正餐', '🍜', '#e8664a'], ['吃', '🍜', '#e8664a'],\n  ['喝', '🍵', '#8a6bd1'], ['逛', '🛍️', '#e2a03f'], ['玩', '🎡', '#3e9bd6'],\n  ['景', '⛩️', '#3f9a6d'], ['住', '🏨', '#6c7a89'],\n];\nconst typeRule = (t) => TYPE_RULES.find(([k]) => String(t || '').includes(k));\n// 标签上显示短名字：去掉较长的括号说明（“（烘焙、零食、小吃等）”），保留短的（“（已订）”）\nconst shortLabel = (t) => String(t || '').replace(/[（(][^（）()]{4,}[）)]/g, '').trim() || t;\nconst PALETTE = ['#f6d6cc', '#f3e3c4', '#d7e8d9', '#d5e3f0', '#e6dcf2', '#f1d9e4'];\nconst UNPLANNED = '未安排';\n\nconst $ = (sel, el = document) => el.querySelector(sel);\nconst $$ = (sel, el = document) => [...el.querySelectorAll(sel)];\nconst esc = (s) => String(s ?? '').replace(/[&<>\"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', \"'\": '&#39;' }[c]));\nconst emojiOf = (t) => typeRule(t)?.[1] || '📌';\nconst colorOf = (t) => typeRule(t)?.[2] || '#d6452b';\nconst hashColor = (s) => PALETTE[[...String(s)].reduce((a, c) => a + c.charCodeAt(0), 0) % PALETTE.length];\n\nfunction toast(msg, ms = 2400) {\n  const el = $('#toast');\n  el.textContent = msg;\n  el.hidden = false;\n  clearTimeout(toast.t);\n  toast.t = setTimeout(() => (el.hidden = true), ms);\n}\n\nasync function api(path, opts = {}) {\n  const isForm = opts.body instanceof FormData;\n  const res = await fetch(path, {\n    credentials: 'same-origin',\n    ...opts,\n    headers: isForm ? {} : { 'Content-Type': 'application/json' },\n  });\n  const data = await res.json().catch(() => ({}));\n  if (res.status === 401 && path !== '/api/login') {\n    showLogin();\n    throw new Error(data.error || '请先输入口令');\n  }\n  if (!res.ok) throw new Error(data.error || `请求失败（${res.status}）`);\n  return data;\n}\n\nconst imgUrl = (token) => `/api/image/${encodeURIComponent(token)}`;\nconst fire = (n) => [1, 2, 3, 4, 5].map((i) => `<span class=\"${i <= n ? '' : 'off'}\">🔥</span>`).join('');\n\n// ---------- 登录 ----------\n\nfunction showLogin() {\n  $('#app').hidden = true;\n  $('#login').hidden = false;\n  setTimeout(() => $('#login-password').focus(), 50);\n}\n\n$('#login-form').addEventListener('submit', async (e) => {\n  e.preventDefault();\n  const btn = e.submitter || $('#login-form button');\n  btn.disabled = true;\n  $('#login-error').textContent = '';\n  try {\n    await api('/api/login', { method: 'POST', body: JSON.stringify({ password: $('#login-password').value }) });\n    $('#login').hidden = true;\n    await load();\n  } catch (err) {\n    $('#login-error').textContent = err.message;\n  } finally {\n    btn.disabled = false;\n  }\n});\n\n// ---------- 数据 ----------\n\nasync function load(fresh = false) {\n  const data = await api(`/api/data${fresh ? '?fresh=1' : ''}`);\n  state.meta = data.meta || {};\n  state.records = data.records || [];\n  $('#login').hidden = true;\n  $('#app').hidden = false;\n  renderFilters();\n  render();\n}\n\nfunction optionsOf(key) {\n  const fromMeta = state.meta[key]?.options || [];\n  const fromData = state.records.map((r) => r[key]).filter(Boolean);\n  return [...new Set([...fromMeta, ...fromData])];\n}\n\nfunction filtered() {\n  const q = state.q.trim().toLowerCase();\n  const list = state.records.filter((r) => {\n    if (state.type && r.type !== state.type) return false;\n    if (state.area && r.area !== state.area) return false;\n    if (q && ![r.name, r.reason, r.area, r.type, r.proposer, r.note, r.location?.address].join(' ').toLowerCase().includes(q)) return false;\n    return true;\n  });\n  const by = {\n    votes: (a, b) => b.voters.length - a.voters.length || b.rating - a.rating,\n    rating: (a, b) => b.rating - a.rating || b.voters.length - a.voters.length,\n    new: (a, b) => b.created - a.created,\n  }[state.sort];\n  return list.sort(by);\n}\n\n// ---------- 渲染 ----------\n\nfunction renderFilters() {\n  const types = optionsOf('type');\n  $('#type-chips').innerHTML = ['', ...types]\n    .map((t) => `<button class=\"chip ${state.type === t ? 'on' : ''}\" data-type=\"${esc(t)}\" title=\"${esc(t)}\">${t ? `${emojiOf(t)} ${esc(shortLabel(t))}` : '全部'}</button>`)\n    .join('');\n  const areas = optionsOf('area');\n  $('#area-filter').innerHTML = `<option value=\"\">全部区域</option>${areas.map((a) => `<option ${state.area === a ? 'selected' : ''}>${esc(a)}</option>`).join('')}`;\n  $('#area-list').innerHTML = areas.map((a) => `<option value=\"${esc(a)}\">`).join('');\n}\n\nfunction render() {\n  const n = state.records.length;\n  const voters = new Set(state.records.flatMap((r) => r.voters));\n  $('#summary').textContent = n ? `${n} 家店 · ${voters.size} 人参与投票` : '还没有店铺';\n  $('#me-name').textContent = state.me || '设置名字';\n  $('#version').textContent = $('#version-sub').textContent = `Ver. ${APP_VERSION}`;\n  $('#toolbar').hidden = state.view === 'plan';\n  if (state.view === 'cards') renderCards();\n  if (state.view === 'map') renderMap();\n  if (state.view === 'plan') renderPlan();\n}\n\nfunction coverHtml(r, cls = 'cover') {\n  const img = r.cover[0]\n    ? `<img src=\"${imgUrl(r.cover[0].token)}\" alt=\"\" loading=\"lazy\" onerror=\"this.replaceWith(Object.assign(document.createElement('div'),{className:'ph',textContent:'${emojiOf(r.type)}'}))\">`\n    : `<div class=\"ph\" style=\"background:${hashColor(r.name)}\">${emojiOf(r.type)}</div>`;\n  const day = r.day && cls === 'cover' ? `<span class=\"day-badge\">${esc(r.day)}</span>` : '';\n  return `<div class=\"${cls}\">${img}${day}</div>`;\n}\n\nfunction voteBtn(r) {\n  const on = state.me && r.voters.includes(state.me);\n  return `<button class=\"vote ${on ? 'on' : ''}\" data-vote=\"${r.id}\" title=\"${esc(r.voters.join('、') || '还没人投')}\">${on ? '❤️' : '🤍'} 想去 <b>${r.voters.length}</b></button>`;\n}\n\nfunction renderCards() {\n  const list = filtered();\n  $('#cards-empty').hidden = list.length > 0;\n  $('#cards-empty').innerHTML = state.records.length\n    ? '<div class=\"empty-emoji\">🔍</div><p>没有符合条件的店</p>'\n    : '<div class=\"empty-emoji\">🍙</div><p>还没有店铺，点右上角「＋ 加一家店」开始吧</p>';\n  $('#cards').innerHTML = list\n    .map((r) => {\n      const tags = [\n        r.type && [`${emojiOf(r.type)} ${shortLabel(r.type)}`, r.type, 'type'],\n        r.area && [`📍 ${r.area}`, r.area, 'area'],\n        r.source && [r.source, r.source, 'src'],\n      ]\n        .filter(Boolean)\n        .map(([label, full, cls]) => `<span class=\"tag tag-${cls}\" title=\"${esc(full)}\">${esc(label)}</span>`)\n        .join('');\n      const by = [r.proposer && `${r.proposer} 提议`, r.budget && `人均 ${r.budget}`].filter(Boolean).join(' · ');\n      return `<article class=\"card\" data-open=\"${r.id}\">\n        ${coverHtml(r)}\n        <div class=\"card-body\">\n          <div class=\"card-title\"><h3>${esc(r.name)}</h3>${r.rating ? `<span class=\"fire\">${fire(r.rating)}</span>` : ''}</div>\n          ${tags ? `<div class=\"tags\">${tags}</div>` : ''}\n          ${r.reason ? `<p class=\"reason\">${esc(r.reason)}</p>` : ''}\n          <div class=\"card-foot\"><span class=\"by\" title=\"${esc(by)}\">${esc(by)}</span>${voteBtn(r)}</div>\n        </div>\n      </article>`;\n    })\n    .join('');\n}\n\nfunction renderMap() {\n  if (!window.L) {\n    $('#map').innerHTML = '<div class=\"empty\">地图组件加载失败，请检查网络后刷新。</div>';\n    return;\n  }\n  if (!state.map) {\n    state.map = L.map('map', { zoomControl: true }).setView([34.99, 135.76], 11);\n    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {\n      maxZoom: 19,\n      attribution: '&copy; OpenStreetMap',\n    }).addTo(state.map);\n    state.markers = L.layerGroup().addTo(state.map);\n  }\n  state.markers.clearLayers();\n  const list = filtered().filter((r) => r.location);\n  $('#map-hint').hidden = list.length > 0;\n  const bounds = [];\n  for (const r of list) {\n    const icon = L.divIcon({\n      className: '',\n      html: `<div class=\"pin\" style=\"background:${colorOf(r.type)}\"><span>${emojiOf(r.type)}</span></div>`,\n      iconSize: [38, 38],\n      iconAnchor: [6, 38],\n      popupAnchor: [13, -36],\n    });\n    const m = L.marker([r.location.lat, r.location.lng], { icon }).addTo(state.markers);\n    m.bindPopup(\n      `<div class=\"pop\"><h4>${esc(r.name)}</h4><p>${esc([r.type, r.area, `${r.voters.length} 人想去`].filter(Boolean).join(' · '))}</p><button data-open=\"${r.id}\">看详情</button></div>`,\n    );\n    bounds.push([r.location.lat, r.location.lng]);\n  }\n  setTimeout(() => {\n    state.map.invalidateSize();\n    if (bounds.length) state.map.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });\n  }, 50);\n}\n\nfunction renderPlan() {\n  const days = [...optionsOf('day').filter((d) => d !== '待定'), '待定', UNPLANNED].filter((d, i, a) => a.indexOf(d) === i);\n  const groups = Object.fromEntries(days.map((d) => [d, []]));\n  for (const r of state.records) (groups[r.day] || groups[UNPLANNED]).push(r);\n  $('#plan').innerHTML = days\n    .map(\n      (d) => `<div class=\"col\" data-day=\"${esc(d)}\">\n        <h3>${esc(d)} <small>${groups[d].length} 家</small></h3>\n        ${groups[d]\n          .sort((a, b) => b.voters.length - a.voters.length)\n          .map(\n            (r) => `<div class=\"mini\" draggable=\"true\" data-id=\"${r.id}\" data-open=\"${r.id}\">\n              <span class=\"mini-emoji\">${emojiOf(r.type)}</span>\n              <div><b>${esc(r.name)}</b><small>${esc([r.area, `❤️ ${r.voters.length}`].filter(Boolean).join(' · '))}</small></div>\n            </div>`,\n          )\n          .join('')}\n      </div>`,\n    )\n    .join('');\n}\n\n// ---------- 详情 ----------\n\nfunction openDetail(id) {\n  const r = state.records.find((x) => x.id === id);\n  if (!r) return;\n  const rows = [\n    ['类型', r.type && `${emojiOf(r.type)} ${r.type}`],\n    ['区域', r.area],\n    ['推荐指数', r.rating ? `<span class=\"fire\">${fire(r.rating)}</span>` : ''],\n    ['推荐理由', r.reason && esc(r.reason).replace(/\\n/g, '<br>')],\n    ['提议人', r.proposer],\n    ['人均预算', r.budget],\n    ['营业时间', r.hours],\n    ['要预约吗', r.reserve],\n    ['位置', r.location && (r.location.name || r.location.address)],\n    ['来源', r.source],\n    ['备注', r.note && esc(r.note).replace(/\\n/g, '<br>')],\n  ].filter(([, v]) => v);\n  const raw = new Set(['推荐指数', '推荐理由', '备注']);\n  const dayOptions = [...optionsOf('day')];\n  const mapsUrl = r.location\n    ? `https://www.google.com/maps/search/?api=1&query=${r.location.lat},${r.location.lng}`\n    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(r.name + ' ' + (r.area || ''))}`;\n\n  $('#detail-body').innerHTML = `\n    ${coverHtml(r, 'detail-cover')}\n    <div class=\"detail-main\">\n      <h2>${esc(r.name)}</h2>\n      <dl class=\"kv\">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${raw.has(k) ? v : esc(v)}</dd>`).join('')}</dl>\n      <div>\n        <span class=\"label-text\">想去的人（${r.voters.length}）</span>\n        <div class=\"voters\">${r.voters.map((v) => `<span class=\"avatar\">${esc(v)}</span>`).join('') || '<span class=\"muted\">还没人投</span>'}</div>\n      </div>\n      <label class=\"label-text\">排进行程\n        <select id=\"detail-day\" data-id=\"${r.id}\" style=\"margin-left:8px;border:1px solid var(--line);border-radius:8px;padding:6px 10px;background:#fff\">\n          <option value=\"\">未安排</option>\n          ${dayOptions.map((d) => `<option ${d === r.day ? 'selected' : ''}>${esc(d)}</option>`).join('')}\n        </select>\n      </label>\n      <div class=\"detail-actions\">\n        ${voteBtn(r)}\n        ${r.link ? `<a class=\"btn\" href=\"${esc(r.link.url)}\" target=\"_blank\" rel=\"noopener noreferrer\">打开原帖 ↗</a>` : ''}\n        <a class=\"btn\" href=\"${esc(mapsUrl)}\" target=\"_blank\" rel=\"noopener noreferrer\">Google 地图 ↗</a>\n        ${r.location ? `<button class=\"btn\" data-locate=\"${r.id}\">在地图上看</button>` : ''}\n        <button class=\"btn\" data-edit=\"${r.id}\">✏️ 编辑</button>\n      </div>\n    </div>`;\n  if (!$('#detail').open) $('#detail').showModal();\n}\n\n// ---------- 投票 / 行程 ----------\n\nfunction askName() {\n  return new Promise((resolve) => {\n    $('#me-input').value = state.me;\n    $('#me').showModal();\n    const done = () => resolve(state.me);\n    $('#me').addEventListener('close', done, { once: true });\n  });\n}\n\n$('#me-form').addEventListener('submit', (e) => {\n  e.preventDefault();\n  const v = $('#me-input').value.trim().replace(/[、,，\\s]/g, '');\n  if (!v) return;\n  state.me = v;\n  store.set('tp_me', v);\n  $('#me').close();\n  render();\n});\n\nasync function vote(id) {\n  if (!state.me) await askName();\n  if (!state.me) return;\n  const r = state.records.find((x) => x.id === id);\n  const before = [...r.voters];\n  const had = r.voters.includes(state.me);\n  r.voters = had ? r.voters.filter((v) => v !== state.me) : [...r.voters, state.me];\n  refreshAfterChange(id);\n  try {\n    const res = await api(`/api/records/${id}/vote`, { method: 'POST', body: JSON.stringify({ name: state.me }) });\n    r.voters = res.voters;\n    refreshAfterChange(id);\n  } catch (err) {\n    r.voters = before;\n    refreshAfterChange(id);\n    toast(err.message);\n  }\n}\n\nasync function moveToDay(id, day) {\n  const r = state.records.find((x) => x.id === id);\n  if (!r) return;\n  const target = day === UNPLANNED ? '' : day;\n  if (r.day === target) return;\n  const before = r.day;\n  r.day = target;\n  refreshAfterChange(id);\n  try {\n    await api(`/api/records/${id}/day`, { method: 'POST', body: JSON.stringify({ day: target }) });\n    toast(target ? `已排进 ${target}` : '已移出行程');\n  } catch (err) {\n    r.day = before;\n    refreshAfterChange(id);\n    toast(err.message);\n  }\n}\n\nfunction refreshAfterChange(id) {\n  render();\n  if ($('#detail').open && $('#detail-day')?.dataset.id === id) openDetail(id);\n}\n\n// ---------- 加店 ----------\n\nfunction fillSelect(sel, key, fallback, emptyLabel) {\n  const opts = optionsOf(key);\n  const list = opts.length ? opts : fallback;\n  sel.innerHTML = `<option value=\"\">${emptyLabel}</option>${list.map((o) => `<option>${esc(o)}</option>`).join('')}`;\n}\n\nfunction renderFirePicker() {\n  $('#fire-picker').innerHTML = [1, 2, 3, 4, 5]\n    .map((i) => `<button type=\"button\" data-fire=\"${i}\" class=\"${i <= state.newRating ? '' : 'off'}\">🔥</button>`)\n    .join('');\n}\n\n// 选项里没有当前值时补上（比如飞书里手动填过的选项）\nfunction setSelect(sel, value) {\n  if (value && ![...sel.options].some((o) => o.value === value)) sel.add(new Option(value, value));\n  sel.value = value || '';\n}\n\nfunction showPicked(place) {\n  $('#geo-picked').hidden = !place;\n  $('#geo-picked-text').textContent = place ? `📍 ${[place.name, place.address].filter(Boolean).join(' — ')}` : '';\n}\n\nfunction showCover(url) {\n  $('#cover-preview').style.backgroundImage = url ? `url(\"${url}\")` : '';\n  $('#cover-preview').textContent = url ? '' : '📷 选一张图';\n  $('#cover-remove').hidden = !url;\n}\n\n// 新建（r 为空）或编辑已有的店\nasync function openForm(r = null) {\n  if (!r && !state.me) await askName();\n  const f = $('#add-form');\n  f.reset();\n  state.editing = r;\n  fillSelect(f.type, 'type', ['吃', '喝', '逛', '玩', '景点', '住'], '选择类型');\n  fillSelect(f.source, 'source', ['小红书', '抖音', 'B站', 'YouTube', 'X', 'Instagram', '其他'], '选择来源');\n  fillSelect(f.reserve, 'reserve', ['是', '否', '不确定'], '不确定');\n  state.newRating = r?.rating || 0;\n  state.picked = r?.location || null;\n  state.locationCleared = false;\n  state.coverFile = null;\n  state.removeCover = false;\n  if (r) {\n    f.name.value = r.name;\n    setSelect(f.type, r.type);\n    f.area.value = r.area;\n    setSelect(f.source, r.source);\n    f.budget.value = r.budget;\n    f.link.value = r.link?.url || '';\n    f.reason.value = r.reason;\n    f.hours.value = r.hours;\n    setSelect(f.reserve, r.reserve);\n    f.note.value = r.note;\n  }\n  $('#form-title').textContent = r ? `编辑「${r.name}」` : '加一家店';\n  $('#add-submit').textContent = r ? '保存修改' : '提交';\n  renderFirePicker();\n  $('#geo-results').innerHTML = '';\n  showPicked(state.picked);\n  showCover(r?.cover[0] ? imgUrl(r.cover[0].token) : '');\n  $('#add-error').textContent = '';\n  $('#add').showModal();\n}\n\nconst openAdd = () => openForm();\n\nasync function searchPlace() {\n  const q = $('#geo-q').value.trim() || $('#add-form').name.value.trim();\n  if (!q) return;\n  $('#geo-results').innerHTML = '<span class=\"muted\">搜索中…</span>';\n  try {\n    const { results } = await api(`/api/geocode?q=${encodeURIComponent(q)}`);\n    state.geoResults = results;\n    $('#geo-results').innerHTML = results.length\n      ? results.map((p, i) => `<button type=\"button\" data-geo=\"${i}\">${esc(p.name)}<small>${esc(p.address)}</small></button>`).join('')\n      : '<span class=\"muted\">没搜到，换个写法试试（日文店名或地址更容易搜到）</span>';\n  } catch (err) {\n    $('#geo-results').innerHTML = `<span class=\"error\">${esc(err.message)}</span>`;\n  }\n}\n\n$('#add-form').addEventListener('submit', async (e) => {\n  e.preventDefault();\n  const f = e.target;\n  const btn = $('#add-submit');\n  const editing = state.editing;\n  const label = editing ? '保存修改' : '提交';\n  btn.disabled = true;\n  $('#add-error').textContent = '';\n  try {\n    let coverToken = '';\n    if (state.coverFile) {\n      btn.textContent = '上传图片…';\n      const fd = new FormData();\n      fd.append('file', state.coverFile);\n      coverToken = (await api('/api/upload', { method: 'POST', body: fd })).token;\n    }\n    btn.textContent = editing ? '保存中…' : '提交中…';\n    const body = {\n      name: f.name.value,\n      type: f.type.value,\n      area: f.area.value,\n      source: f.source.value,\n      budget: f.budget.value,\n      link: f.link.value,\n      reason: f.reason.value,\n      hours: f.hours.value,\n      reserve: f.reserve.value,\n      note: f.note.value,\n      rating: state.newRating,\n      coverToken: coverToken || undefined,\n    };\n    if (state.picked) body.location = { lat: state.picked.lat, lng: state.picked.lng };\n    else if (editing && state.locationCleared) body.location = null;\n\n    if (editing) {\n      if (!coverToken && state.removeCover) body.removeCover = true;\n      await api(`/api/records/${editing.id}`, { method: 'PUT', body: JSON.stringify(body) });\n      $('#add').close();\n      toast('已保存 ✅');\n      await load(true);\n      if ($('#detail').open) openDetail(editing.id);\n    } else {\n      body.proposer = state.me;\n      await api('/api/records', { method: 'POST', body: JSON.stringify(body) });\n      $('#add').close();\n      toast(`已加入「${body.name}」🎉`);\n      await load(true);\n    }\n  } catch (err) {\n    $('#add-error').textContent = err.message;\n  } finally {\n    btn.disabled = false;\n    btn.textContent = label;\n  }\n});\n\n// ---------- 事件 ----------\n\ndocument.addEventListener('click', (e) => {\n  const t = e.target;\n  const voteEl = t.closest('[data-vote]');\n  if (voteEl) {\n    e.stopPropagation();\n    vote(voteEl.dataset.vote);\n    return;\n  }\n  const editBtn = t.closest('[data-edit]');\n  if (editBtn) {\n    openForm(state.records.find((x) => x.id === editBtn.dataset.edit));\n    return;\n  }\n  const locate = t.closest('[data-locate]');\n  if (locate) {\n    $('#detail').close();\n    switchView('map');\n    const r = state.records.find((x) => x.id === locate.dataset.locate);\n    setTimeout(() => state.map?.setView([r.location.lat, r.location.lng], 16), 120);\n    return;\n  }\n  const open = t.closest('[data-open]');\n  if (open) {\n    openDetail(open.dataset.open);\n    return;\n  }\n  if (t.closest('[data-close]')) {\n    t.closest('dialog')?.close();\n    return;\n  }\n  const chip = t.closest('[data-type]');\n  if (chip) {\n    state.type = chip.dataset.type;\n    renderFilters();\n    render();\n    return;\n  }\n  const fireBtn = t.closest('[data-fire]');\n  if (fireBtn) {\n    const n = Number(fireBtn.dataset.fire);\n    state.newRating = state.newRating === n ? 0 : n;\n    renderFirePicker();\n    return;\n  }\n  const geo = t.closest('[data-geo]');\n  if (geo) {\n    state.picked = state.geoResults[Number(geo.dataset.geo)];\n    state.locationCleared = false;\n    $('#geo-results').innerHTML = '';\n    showPicked(state.picked);\n  }\n});\n\n// 点弹窗外面的遮罩关闭\nfor (const d of $$('dialog')) {\n  d.addEventListener('click', (e) => {\n    if (e.target === d && d.id !== 'me') d.close();\n  });\n}\n\ndocument.addEventListener('change', (e) => {\n  if (e.target.id === 'detail-day') moveToDay(e.target.dataset.id, e.target.value || UNPLANNED);\n});\n\nfunction switchView(view) {\n  state.view = view;\n  for (const b of $$('.tab')) b.classList.toggle('active', b.dataset.view === view);\n  for (const v of ['cards', 'map', 'plan']) $(`#view-${v}`).hidden = v !== view;\n  render();\n}\n\nfor (const b of $$('.tab')) b.addEventListener('click', () => switchView(b.dataset.view));\n$('#search').addEventListener('input', (e) => { state.q = e.target.value; render(); });\n$('#area-filter').addEventListener('change', (e) => { state.area = e.target.value; render(); });\n$('#sort').addEventListener('change', (e) => { state.sort = e.target.value; render(); });\n$('#add-btn').addEventListener('click', openAdd);\n$('#me-btn').addEventListener('click', askName);\n$('#geo-btn').addEventListener('click', searchPlace);\n$('#geo-q').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); searchPlace(); } });\n$('#refresh-btn').addEventListener('click', async () => {\n  try { await load(true); toast('已刷新'); } catch (err) { toast(err.message); }\n});\n$('#cover-input').addEventListener('change', (e) => {\n  const file = e.target.files[0];\n  if (!file) return;\n  if (file.size > 10 * 1024 * 1024) { toast('图片太大了，请小于 10MB'); return; }\n  state.coverFile = file;\n  state.removeCover = false;\n  showCover(URL.createObjectURL(file));\n});\n$('#cover-remove').addEventListener('click', () => {\n  state.coverFile = null;\n  state.removeCover = true;\n  $('#cover-input').value = '';\n  showCover('');\n});\n$('#geo-clear').addEventListener('click', () => {\n  state.picked = null;\n  state.locationCleared = true;\n  showPicked(null);\n});\n\n// 行程看板拖拽\nconst planEl = $('#plan');\nplanEl.addEventListener('dragstart', (e) => {\n  const card = e.target.closest('.mini');\n  if (!card) return;\n  e.dataTransfer.setData('text/plain', card.dataset.id);\n  card.classList.add('dragging');\n});\nplanEl.addEventListener('dragend', (e) => e.target.closest('.mini')?.classList.remove('dragging'));\nplanEl.addEventListener('dragover', (e) => {\n  const col = e.target.closest('.col');\n  if (!col) return;\n  e.preventDefault();\n  $$('.col.over').forEach((c) => c !== col && c.classList.remove('over'));\n  col.classList.add('over');\n});\nplanEl.addEventListener('dragleave', (e) => {\n  const col = e.target.closest('.col');\n  if (col && !col.contains(e.relatedTarget)) col.classList.remove('over');\n});\nplanEl.addEventListener('drop', (e) => {\n  const col = e.target.closest('.col');\n  if (!col) return;\n  e.preventDefault();\n  col.classList.remove('over');\n  moveToDay(e.dataTransfer.getData('text/plain'), col.dataset.day);\n});\n\n// 页面重新可见时自动拉一次最新数据\ndocument.addEventListener('visibilitychange', () => {\n  if (document.visibilityState === 'visible' && !$('#app').hidden) load().catch(() => {});\n});\n\nload().catch((err) => {\n  if (!$('#login').hidden) return;\n  document.body.insertAdjacentHTML('afterbegin', `<p class=\"error\" style=\"padding:16px\">${esc(err.message)}</p>`);\n});\n"},"/index.html":{"type":"text/html; charset=utf-8","body":"<!DOCTYPE html>\n<html lang=\"zh-CN\">\n<head>\n  <meta charset=\"utf-8\" />\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1, viewport-fit=cover\" />\n  <title>🗾 旅行店铺提议</title>\n  <meta name=\"robots\" content=\"noindex, nofollow\" />\n  <link rel=\"icon\" href=\"data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🗾</text></svg>\" />\n  <link rel=\"stylesheet\" href=\"https://unpkg.com/leaflet@1.9.4/dist/leaflet.css\" />\n  <link rel=\"stylesheet\" href=\"/style.css\" />\n</head>\n<body>\n  <!-- 口令 -->\n  <div id=\"login\" class=\"login\" hidden>\n    <form id=\"login-form\" class=\"login-card\">\n      <div class=\"login-emoji\">🗾</div>\n      <h1>旅行店铺提议</h1>\n      <p>输入你们约定的口令</p>\n      <input id=\"login-password\" type=\"password\" autocomplete=\"current-password\" placeholder=\"口令\" required />\n      <button class=\"btn primary\" type=\"submit\">进入</button>\n      <p id=\"login-error\" class=\"error\"></p>\n    </form>\n  </div>\n\n  <div id=\"app\" hidden>\n    <header class=\"top\">\n      <div class=\"brand\">\n        <span class=\"brand-mark\">🗾</span>\n        <div>\n          <h1>旅行店铺提议</h1>\n          <p class=\"muted\"><span id=\"summary\">加载中…</span><span class=\"version-sub\"> · <span id=\"version-sub\"></span></span></p>\n        </div>\n      </div>\n      <div class=\"top-actions\">\n        <span id=\"version\" class=\"version\" title=\"当前版本\"></span>\n        <button id=\"me-btn\" class=\"chip-btn\" title=\"改名字\">🙋 <span id=\"me-name\">设置名字</span></button>\n        <button id=\"refresh-btn\" class=\"icon-btn\" title=\"刷新\">↻</button>\n        <button id=\"add-btn\" class=\"btn primary\">＋ 加一家店</button>\n      </div>\n    </header>\n\n    <nav class=\"tabs\" role=\"tablist\">\n      <button class=\"tab active\" data-view=\"cards\" role=\"tab\">🃏 卡片</button>\n      <button class=\"tab\" data-view=\"map\" role=\"tab\">🗺️ 地图</button>\n      <button class=\"tab\" data-view=\"plan\" role=\"tab\">📅 行程</button>\n    </nav>\n\n    <div class=\"toolbar\" id=\"toolbar\">\n      <input id=\"search\" type=\"search\" placeholder=\"搜店名、理由、区域…\" />\n      <div id=\"type-chips\" class=\"chips\"></div>\n      <select id=\"area-filter\"><option value=\"\">全部区域</option></select>\n      <select id=\"sort\">\n        <option value=\"votes\">按想去人数</option>\n        <option value=\"rating\">按推荐指数</option>\n        <option value=\"new\">最新加入</option>\n      </select>\n    </div>\n\n    <main>\n      <section id=\"view-cards\" class=\"view\">\n        <div id=\"cards\" class=\"grid\"></div>\n        <div id=\"cards-empty\" class=\"empty\" hidden>\n          <div class=\"empty-emoji\">🍙</div>\n          <p>还没有店铺，点右上角「＋ 加一家店」开始吧</p>\n        </div>\n      </section>\n      <section id=\"view-map\" class=\"view\" hidden>\n        <div id=\"map\"></div>\n        <div id=\"map-hint\" class=\"map-hint\" hidden>还没有店铺填了「位置」。加店时搜一下地点，或者在飞书里填「位置」字段，就会出现在地图上。</div>\n      </section>\n      <section id=\"view-plan\" class=\"view\" hidden>\n        <p class=\"muted plan-tip\">把卡片拖到某一天就能排进行程（手机上点开卡片改）。</p>\n        <div id=\"plan\" class=\"plan\"></div>\n      </section>\n    </main>\n  </div>\n\n  <!-- 详情 -->\n  <dialog id=\"detail\" class=\"modal\">\n    <button class=\"modal-close\" data-close>✕</button>\n    <div id=\"detail-body\"></div>\n  </dialog>\n\n  <!-- 加店 -->\n  <dialog id=\"add\" class=\"modal\">\n    <button class=\"modal-close\" data-close>✕</button>\n    <form id=\"add-form\" class=\"form\">\n      <h2 id=\"form-title\">加一家店</h2>\n      <label class=\"full\">店名 *<input name=\"name\" required maxlength=\"80\" placeholder=\"比如：一兰拉面 道顿堀店\" /></label>\n      <label>类型<select name=\"type\"></select></label>\n      <label>区域<input name=\"area\" list=\"area-list\" maxlength=\"40\" placeholder=\"比如：难波\" /></label>\n      <datalist id=\"area-list\"></datalist>\n      <label>来源平台<select name=\"source\"></select></label>\n      <label>人均预算<input name=\"budget\" maxlength=\"40\" placeholder=\"比如：1500 日元\" /></label>\n      <label class=\"full\">原帖 / 视频链接<input name=\"link\" type=\"url\" placeholder=\"https://…\" /></label>\n      <label class=\"full\">推荐理由<textarea name=\"reason\" rows=\"3\" maxlength=\"1000\" placeholder=\"为什么想去？\"></textarea></label>\n      <label>营业时间 / 休息日<input name=\"hours\" maxlength=\"120\" placeholder=\"11:00-21:00 / 周三休\" /></label>\n      <label>要预约吗<select name=\"reserve\"></select></label>\n      <div class=\"full\">\n        <span class=\"label-text\">推荐指数</span>\n        <div id=\"fire-picker\" class=\"fire-picker\"></div>\n      </div>\n      <div class=\"full\">\n        <span class=\"label-text\">位置（会显示在地图上）</span>\n        <div class=\"geo-row\">\n          <input id=\"geo-q\" placeholder=\"搜店名或地址\" />\n          <button type=\"button\" id=\"geo-btn\" class=\"btn\">搜索</button>\n        </div>\n        <div id=\"geo-results\" class=\"geo-results\"></div>\n        <div id=\"geo-picked\" class=\"geo-picked\" hidden><span id=\"geo-picked-text\"></span><button type=\"button\" id=\"geo-clear\" class=\"link-btn\">清除位置</button></div>\n      </div>\n      <div class=\"full\">\n        <span class=\"label-text\">封面图（截图也行）</span>\n        <label class=\"upload\">\n          <input id=\"cover-input\" type=\"file\" accept=\"image/*\" />\n          <span id=\"cover-preview\" class=\"cover-preview\">📷 选一张图</span>\n        </label>\n        <button type=\"button\" id=\"cover-remove\" class=\"link-btn\" hidden>移除封面</button>\n      </div>\n      <label class=\"full\">备注<textarea name=\"note\" rows=\"2\" maxlength=\"1000\" placeholder=\"比如：要提前一天预约、只收现金\"></textarea></label>\n      <p id=\"add-error\" class=\"error full\"></p>\n      <div class=\"form-actions full\">\n        <button type=\"button\" class=\"btn\" data-close>取消</button>\n        <button type=\"submit\" class=\"btn primary\" id=\"add-submit\">提交</button>\n      </div>\n    </form>\n  </dialog>\n\n  <!-- 名字 -->\n  <dialog id=\"me\" class=\"modal small\">\n    <form id=\"me-form\" class=\"form\">\n      <h2>你是谁？</h2>\n      <p class=\"muted full\">用来记录谁想去哪家店，朋友之间看得懂就行。</p>\n      <label class=\"full\"><input id=\"me-input\" maxlength=\"20\" required placeholder=\"你的名字或昵称\" /></label>\n      <div class=\"form-actions full\">\n        <button type=\"submit\" class=\"btn primary\">好</button>\n      </div>\n    </form>\n  </dialog>\n\n  <div id=\"toast\" class=\"toast\" hidden></div>\n\n  <script src=\"https://unpkg.com/leaflet@1.9.4/dist/leaflet.js\" defer></script>\n  <script src=\"/app.js\" defer></script>\n</body>\n</html>\n"},"/style.css":{"type":"text/css; charset=utf-8","body":":root {\n  --bg: #f6f1e9;\n  --paper: #fffdf9;\n  --ink: #2a2420;\n  --muted: #857a70;\n  --line: #e8dfd3;\n  --accent: #d6452b;      /* 朱色 */\n  --accent-soft: #fbe6e1;\n  --teal: #2f6b6f;\n  --shadow: 0 1px 2px rgba(60, 40, 20, .06), 0 6px 20px rgba(60, 40, 20, .07);\n  --radius: 16px;\n  font-family: -apple-system, BlinkMacSystemFont, \"PingFang SC\", \"Hiragino Sans\", \"Noto Sans CJK SC\", \"Microsoft YaHei\", sans-serif;\n  color: var(--ink);\n  background: var(--bg);\n}\n\n* { box-sizing: border-box; }\nbody { margin: 0; min-height: 100vh; background: var(--bg); }\n[hidden] { display: none !important; }\nh1, h2, h3 { margin: 0; letter-spacing: .02em; }\nbutton, input, select, textarea { font: inherit; color: inherit; }\n.muted { color: var(--muted); margin: 0; font-size: 13px; }\n.error { color: var(--accent); min-height: 1em; margin: 0; font-size: 13px; }\n\n/* ---------- 按钮 ---------- */\n.btn {\n  border: 1px solid var(--line); background: var(--paper); border-radius: 999px;\n  padding: 8px 16px; cursor: pointer; transition: transform .1s, background .15s;\n  white-space: nowrap;\n}\n.btn:hover { background: #fff; }\n.btn:active { transform: scale(.97); }\n.btn.primary { background: var(--accent); border-color: var(--accent); color: #fff; font-weight: 600; }\n.btn.primary:hover { background: #c33a22; }\n.btn:disabled { opacity: .6; cursor: wait; }\n.icon-btn, .chip-btn {\n  border: 1px solid var(--line); background: var(--paper); border-radius: 999px; cursor: pointer;\n  height: 38px; padding: 0 14px; font-size: 14px;\n}\n.icon-btn { width: 38px; padding: 0; font-size: 18px; }\n.chip-btn { white-space: nowrap; max-width: 140px; overflow: hidden; text-overflow: ellipsis; }\n.top-actions > * { flex-shrink: 0; }\n.version-sub { display: none; }\n\n/* ---------- 登录 ---------- */\n.login { position: fixed; inset: 0; display: grid; place-items: center; padding: 24px;\n  background: radial-gradient(circle at 30% 20%, #fff6ec, var(--bg) 60%); }\n.login-card { background: var(--paper); padding: 36px 32px; border-radius: 24px; box-shadow: var(--shadow);\n  width: min(360px, 100%); display: grid; gap: 12px; text-align: center; }\n.login-emoji { font-size: 48px; }\n.login-card p { margin: 0; color: var(--muted); }\n.login-card input { padding: 12px 14px; border-radius: 12px; border: 1px solid var(--line); background: #fff; text-align: center; font-size: 16px; }\n\n/* ---------- 顶部 ---------- */\n.top { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;\n  padding: 18px clamp(16px, 4vw, 40px) 8px; }\n.brand { display: flex; align-items: center; gap: 12px; }\n.brand-mark { font-size: 34px; width: 52px; height: 52px; display: grid; place-items: center;\n  background: var(--paper); border-radius: 14px; box-shadow: var(--shadow); }\n.brand h1 { font-size: 22px; }\n.top-actions { display: flex; gap: 8px; align-items: center; }\n.version { font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums; letter-spacing: .03em;\n  padding: 4px 10px; border: 1px dashed var(--line); border-radius: 999px; white-space: nowrap; }\n\n.tabs { display: flex; gap: 4px; padding: 8px clamp(16px, 4vw, 40px) 0; }\n.tab { border: 0; background: transparent; padding: 10px 16px; border-radius: 12px 12px 0 0; cursor: pointer;\n  color: var(--muted); font-weight: 600; }\n.tab.active { background: var(--paper); color: var(--ink); box-shadow: 0 -1px 0 var(--line) inset; }\n\n.toolbar { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; background: var(--paper);\n  padding: 14px clamp(16px, 4vw, 40px); border-bottom: 1px solid var(--line); position: sticky; top: 0; z-index: 500; }\n.toolbar input[type=search], .toolbar select {\n  height: 36px; border-radius: 999px; border: 1px solid var(--line); background: #fff; padding: 0 14px; }\n.toolbar input[type=search] { flex: 1 1 200px; max-width: 320px; }\n.chips { display: flex; gap: 6px; flex-wrap: wrap; }\n.chip { border: 1px solid var(--line); background: #fff; border-radius: 999px; height: 32px; padding: 0 12px; cursor: pointer;\n  font-size: 13px; display: inline-flex; align-items: center; white-space: nowrap; }\n.chip.on { background: var(--ink); border-color: var(--ink); color: #fff; }\n\nmain { padding: 20px clamp(16px, 4vw, 40px) 60px; }\n\n/* ---------- 卡片 ---------- */\n.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 18px; }\n.card { background: var(--paper); border-radius: var(--radius); overflow: hidden; box-shadow: var(--shadow);\n  cursor: pointer; display: flex; flex-direction: column; transition: transform .15s, box-shadow .15s; }\n.card:hover { transform: translateY(-3px); box-shadow: 0 2px 4px rgba(60,40,20,.06), 0 14px 32px rgba(60,40,20,.12); }\n.cover { position: relative; aspect-ratio: 4 / 3; background: #eee; overflow: hidden; }\n.cover img { width: 100%; height: 100%; object-fit: cover; display: block; }\n.ph { width: 100%; height: 100%; display: grid; place-items: center; font-size: 56px; }\n.day-badge { position: absolute; top: 10px; left: 10px; background: rgba(255,255,255,.92); border-radius: 999px;\n  padding: 3px 10px; font-size: 12px; font-weight: 700; color: var(--teal); }\n.card-body { padding: 14px 16px 16px; display: flex; flex-direction: column; gap: 8px; flex: 1; min-width: 0; }\n.card-title { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; min-width: 0; }\n.card-title h3 { font-size: 17px; line-height: 1.35; min-width: 0; overflow-wrap: anywhere; }\n.fire { font-size: 12px; white-space: nowrap; letter-spacing: -2px; flex-shrink: 0; line-height: 24px; }\n.fire .off { filter: grayscale(1); opacity: .25; }\n.tags { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; min-width: 0; }\n.tag { display: inline-flex; align-items: center; max-width: 100%; height: 24px; padding: 0 10px; border-radius: 999px;\n  font-size: 12px; line-height: 1; background: #f1ece5; color: #5f554c;\n  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }\n.tag-type { background: #fbe6e1; color: #b23a22; }\n.tag-area { background: #e6f0ee; color: var(--teal); }\n.reason { margin: 0; font-size: 14px; line-height: 1.55; color: #4a423b;\n  display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }\n.card-foot { margin-top: auto; display: flex; justify-content: space-between; align-items: center; gap: 8px; padding-top: 4px; min-width: 0; }\n.by { font-size: 12px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; flex: 1; }\n.vote { border: 1px solid var(--line); background: #fff; border-radius: 999px; padding: 5px 12px; cursor: pointer;\n  font-size: 13px; display: inline-flex; gap: 6px; align-items: center; transition: all .15s; flex-shrink: 0; }\n.vote:hover { border-color: var(--accent); }\n.vote.on { background: var(--accent-soft); border-color: var(--accent); color: var(--accent); font-weight: 600; }\n\n.empty { text-align: center; padding: 80px 20px; color: var(--muted); }\n.empty-emoji { font-size: 56px; margin-bottom: 8px; }\n\n/* ---------- 地图 ---------- */\n#map { height: calc(100vh - 230px); min-height: 420px; border-radius: var(--radius); box-shadow: var(--shadow); z-index: 1; }\n.map-hint { margin-top: 12px; background: var(--paper); border-radius: 12px; padding: 12px 16px; color: var(--muted); font-size: 14px; }\n.pin { width: 38px; height: 38px; border-radius: 50% 50% 50% 4px; transform: rotate(-45deg);\n  display: grid; place-items: center; box-shadow: 0 3px 8px rgba(0,0,0,.25); border: 2px solid #fff; }\n.pin span { transform: rotate(45deg); font-size: 18px; }\n.leaflet-popup-content { margin: 12px 14px; font-family: inherit; }\n.pop h4 { margin: 0 0 4px; font-size: 15px; }\n.pop p { margin: 0 0 8px; color: var(--muted); font-size: 12px; }\n.pop button { border: 0; background: var(--accent); color: #fff; border-radius: 999px; padding: 4px 12px; cursor: pointer; }\n\n/* ---------- 行程 ---------- */\n.plan-tip { margin-bottom: 12px; }\n.plan { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(250px, 1fr); gap: 16px; overflow-x: auto; padding-bottom: 12px; }\n.col { background: #efe8de; border-radius: var(--radius); padding: 12px; min-height: 220px; transition: background .15s; }\n.col.over { background: var(--accent-soft); }\n.col h3 { font-size: 15px; display: flex; justify-content: space-between; padding: 4px 4px 10px; }\n.col h3 small { color: var(--muted); font-weight: 400; }\n.mini { background: var(--paper); border-radius: 12px; padding: 10px 12px; margin-bottom: 8px; cursor: grab;\n  box-shadow: 0 1px 2px rgba(0,0,0,.05); display: flex; gap: 10px; align-items: center; }\n.mini.dragging { opacity: .4; }\n.mini-emoji { font-size: 20px; }\n.mini b { display: block; font-size: 14px; }\n.mini small { color: var(--muted); font-size: 12px; }\n\n/* ---------- 弹窗 ---------- */\n.modal { border: 0; border-radius: 22px; padding: 0; width: min(640px, calc(100vw - 24px)); max-height: calc(100vh - 40px);\n  background: var(--paper); box-shadow: 0 20px 60px rgba(0,0,0,.25); }\n.modal.small { width: min(380px, calc(100vw - 24px)); }\n.modal::backdrop { background: rgba(30, 20, 10, .45); backdrop-filter: blur(2px); }\n.modal-close { position: absolute; top: 12px; right: 12px; z-index: 2; border: 0; width: 34px; height: 34px;\n  border-radius: 50%; background: rgba(255,255,255,.9); cursor: pointer; font-size: 15px; box-shadow: 0 1px 4px rgba(0,0,0,.15); }\n\n.detail-cover { aspect-ratio: 16 / 9; background: #eee; }\n.detail-cover img { width: 100%; height: 100%; object-fit: cover; display: block; }\n.detail-main { padding: 20px 24px 24px; display: grid; gap: 14px; }\n.detail-main h2 { font-size: 22px; }\n.kv { display: grid; grid-template-columns: 96px 1fr; gap: 8px 12px; font-size: 14px; }\n.kv dt { color: var(--muted); }\n.kv dd { margin: 0; word-break: break-word; }\n.detail-actions { display: flex; gap: 8px; flex-wrap: wrap; }\n.detail-actions a { text-decoration: none; }\n.voters { display: flex; gap: 6px; flex-wrap: wrap; }\n.avatar { background: var(--accent-soft); color: var(--accent); border-radius: 999px; padding: 3px 10px; font-size: 13px; }\n\n.form { padding: 24px; display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }\n.form h2 { grid-column: 1 / -1; font-size: 20px; }\n.form .full { grid-column: 1 / -1; }\n.form label { display: grid; gap: 6px; font-size: 13px; color: var(--muted); }\n.label-text { display: block; font-size: 13px; color: var(--muted); margin-bottom: 6px; }\n.form input:not([type=file]), .form select, .form textarea {\n  border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px; background: #fff; color: var(--ink); width: 100%; }\n.form textarea { resize: vertical; }\n.form-actions { display: flex; justify-content: flex-end; gap: 8px; }\n.fire-picker { display: flex; gap: 4px; }\n.fire-picker button { border: 0; background: none; font-size: 26px; cursor: pointer; padding: 0 2px; }\n.fire-picker button.off { filter: grayscale(1); opacity: .25; }\n.geo-row { display: flex; gap: 8px; }\n.geo-results { display: grid; gap: 6px; margin-top: 8px; }\n.geo-results button { text-align: left; border: 1px solid var(--line); background: #fff; border-radius: 10px; padding: 8px 12px; cursor: pointer; }\n.geo-results button small { display: block; color: var(--muted); font-size: 12px; }\n.geo-picked { margin-top: 8px; background: #e9f3f1; color: var(--teal); border-radius: 10px; padding: 8px 12px; font-size: 13px;\n  display: flex; justify-content: space-between; align-items: center; gap: 10px; }\n.link-btn { border: 0; background: none; color: var(--accent); cursor: pointer; font-size: 13px; padding: 4px 0; white-space: nowrap; }\n.upload input { display: none; }\n.cover-preview { display: grid; place-items: center; height: 120px; border: 2px dashed var(--line); border-radius: 12px;\n  cursor: pointer; color: var(--muted); background-size: cover; background-position: center; }\n\n.toast { position: fixed; left: 50%; bottom: 28px; transform: translateX(-50%); background: var(--ink); color: #fff;\n  padding: 10px 18px; border-radius: 999px; font-size: 14px; z-index: 2000; box-shadow: var(--shadow); }\n\n@media (max-width: 640px) {\n  .brand h1 { font-size: 18px; }\n  .top-actions { width: 100%; }\n  #add-btn { margin-left: auto; }\n  .version { display: none; }\n  .version-sub { display: inline; }\n  .chip-btn { padding: 0 10px; }\n  .form { grid-template-columns: 1fr; }\n  .kv { grid-template-columns: 80px 1fr; }\n  #map { height: calc(100vh - 290px); }\n  .cover { aspect-ratio: 16 / 9; }\n  .grid { gap: 14px; }\n}\n"}};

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
