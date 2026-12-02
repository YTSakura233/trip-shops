// 模拟飞书开放平台，供本地测试使用
export function installMockFeishu() {
  const db = {
    fields: [
      { field_name: '店名', type: 1 },
      { field_name: '封面图', type: 17 },
      { field_name: '推荐指数', type: 2 },
      { field_name: '类型', type: 3, property: { options: ['吃', '喝', '逛', '玩', '景点', '住'].map((name) => ({ name })) } },
      { field_name: '区域', type: 3, property: { options: [{ name: '祇园' }, { name: '岚山' }] } },
      { field_name: '来源平台', type: 3, property: { options: [{ name: '小红书' }, { name: 'B站' }] } },
      { field_name: '链接', type: 15 },
      { field_name: '推荐理由', type: 1 },
      { field_name: '提议人', type: 1 },
      { field_name: '预算(人均)', type: 1 },
      { field_name: '营业时间|休息日', type: 1 },
      { field_name: '是否需要预约', type: 3, property: { options: [{ name: '是' }, { name: '否' }] } },
      { field_name: '行程安排', type: 3, property: { options: ['Day 1', 'Day 2', 'Day 3', '待定'].map((name) => ({ name })) } },
      { field_name: '备注', type: 1 },
      { field_name: '位置', type: 22 },
    ],
    records: [
      {
        record_id: 'recA1b2c3',
        created_time: 1,
        fields: {
          店名: [{ type: 'text', text: '中村藤吉 本店' }],
          推荐指数: 5,
          类型: '喝',
          区域: '宇治',
          来源平台: '小红书',
          链接: { link: 'https://example.com/note/1', text: '小红书笔记' },
          推荐理由: [{ type: 'text', text: '抹茶冻巨好吃，排队也值' }],
          提议人: [{ type: 'text', text: '小明' }],
          '预算(人均)': '1500 日元',
          行程安排: 'Day 1',
          位置: { location: '135.8001,34.8899', name: '中村藤吉本店', full_address: '京都府宇治市宇治壱番10' },
          想去的人: [{ type: 'text', text: '小明、小红' }],
        },
      },
      {
        record_id: 'recD4e5f6',
        created_time: 2,
        fields: {
          店名: '岚山竹林',
          推荐指数: 4,
          类型: '景点',
          区域: '岚山',
          来源平台: 'B站',
          推荐理由: '早上七点去人少，拍照好看',
          提议人: '小红',
          位置: { location: '135.6713,35.0170', name: '竹林の小径' },
          封面图: [{ file_token: 'boxcnFAKEtoken123', name: 'a.jpg', type: 'image/jpeg' }],
        },
      },
      {
        record_id: 'recG7h8i9',
        created_time: 3,
        fields: { 店名: '锦市场', 类型: '逛', 区域: '四条', 推荐理由: '边走边吃', 提议人: '阿杰' },
      },
      { record_id: 'recEmpty01', created_time: 4, fields: {} },
    ],
    writes: [],
  };

  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const method = (init.method || 'GET').toUpperCase();
    const ok = (data) => new Response(JSON.stringify({ code: 0, msg: 'success', data }), { headers: { 'Content-Type': 'application/json' } });

    if (url.hostname === 'nominatim.openstreetmap.org') {
      return new Response(JSON.stringify([{ name: '伏见稻荷大社', display_name: '伏见稻荷大社, 京都市伏见区, 日本', lat: '34.9671', lon: '135.7727' }]));
    }
    if (url.hostname !== 'open.feishu.cn') return realFetch(input, init);

    const p = url.pathname;
    if (p.endsWith('/tenant_access_token/internal')) {
      const body = JSON.parse(init.body);
      if (body.app_secret !== 'secret') return new Response(JSON.stringify({ code: 10014, msg: 'app secret invalid' }));
      return new Response(JSON.stringify({ code: 0, tenant_access_token: 't-test', expire: 7200 }));
    }
    if (init.headers?.Authorization !== 'Bearer t-test') return new Response(JSON.stringify({ code: 99991663, msg: 'bad token' }));

    if (p.endsWith('/fields') && method === 'GET') return ok({ items: db.fields, has_more: false });
    if (p.endsWith('/fields') && method === 'POST') {
      const f = JSON.parse(init.body);
      db.fields.push(f);
      db.writes.push({ createField: f });
      return ok({ field: f });
    }
    if (p.endsWith('/records/search')) return ok({ items: db.records, has_more: false });
    if (p.endsWith('/records') && method === 'POST') {
      const { fields } = JSON.parse(init.body);
      const rec = { record_id: `recNew${db.records.length}`, created_time: Date.now(), fields };
      db.records.push(rec);
      db.writes.push({ create: fields });
      return ok({ record: rec });
    }
    const m = p.match(/\/records\/(rec\w+)$/);
    if (m) {
      const rec = db.records.find((r) => r.record_id === m[1]);
      if (!rec) return new Response(JSON.stringify({ code: 1254043, msg: 'RecordIdNotFound' }));
      if (method === 'GET') return ok({ record: rec });
      if (method === 'PUT') {
        const { fields } = JSON.parse(init.body);
        for (const [k, v] of Object.entries(fields)) v === null ? delete rec.fields[k] : (rec.fields[k] = v);
        db.writes.push({ update: m[1], fields });
        return ok({ record: rec });
      }
    }
    if (p.endsWith('/medias/upload_all')) {
      const fd = init.body;
      db.writes.push({ upload: fd.get('file_name'), parent: fd.get('parent_type') });
      return ok({ file_token: 'boxcnUPLOADED123' });
    }
    if (p.includes('/medias/') && p.endsWith('/download')) {
      // 1x1 的橙色 PNG
      const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
      return new Response(png, { headers: { 'Content-Type': 'image/png' } });
    }
    return new Response(JSON.stringify({ code: 404, msg: `mock: no route ${method} ${p}` }));
  };
  return db;
}

export const ENV = {
  FEISHU_APP_ID: 'cli_test',
  FEISHU_APP_SECRET: 'secret',
  FEISHU_APP_TOKEN: 'bascnTESTAPPTOKEN000',
  FEISHU_TABLE_ID: 'tblTEST000',
  SITE_PASSWORD: 'test-password',
  SESSION_SECRET: 'x'.repeat(40),
};
