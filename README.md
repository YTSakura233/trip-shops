# 🗾 旅行店铺提议网站

把一张飞书多维表格做成和朋友一起选店的网页，部署在 Cloudflare Workers 上。

- 进入网页要输入口令
- 三个视图：🃏 卡片墙、🗺️ 地图、📅 行程看板（可以拖拽排日程）
- 网页上可以：加店（带封面图、地点搜索）、投票「想去」、把店排进某一天
- 所有数据都存在飞书表格里，网页和飞书两边改动会互相同步

```
public/         网页（index.html / style.css / app.js）
src/worker.js   后端（Cloudflare Worker，负责调用飞书 API）
dist/worker.js  单文件版（页面已内嵌，可以直接贴到 Cloudflare 网页后台）
test/           本地测试（模拟飞书）
```

---

## 第 1 步：在飞书开放平台创建应用

1. 打开 <https://open.feishu.cn/app>，点「创建企业自建应用」，名字随便起（比如「旅行网站」）。
2. 在「凭证与基础信息」里记下 **App ID**（cli_ 开头）和 **App Secret**。App Secret 是密钥，不要发给别人，也不要贴到聊天里。
3. 打开「权限管理」，搜索并开通这三个权限：
   - 查看、评论、编辑和管理多维表格（`bitable:app`）
   - 上传图片和附件到云文档中（`docs:document.media:upload`）
   - 下载云文档中的图片和附件（`docs:document.media:download`）
4. 打开「版本管理与发布」，创建一个版本并发布。如果需要审核，就去飞书管理后台的「应用审核」里通过。个人版的话，管理员就是你自己。
5. 回到飞书里的那张多维表格，点右上角「···」→「更多」→「添加文档应用」，选刚才那个应用，权限给「可编辑」。

> 这一步不做的话，网页会报「飞书接口出错 91403」之类的权限错误。

第一次打开网页时，后端会自动在表格里加一列「想去的人」，用来记录投票。

## 第 2 步：部署到 Cloudflare

有两种方式，任选一种。

### 方式 A：用命令行（推荐，以后改起来方便）

需要先装好 Node.js 18 或更高版本。

```bash
npm install
npx wrangler login                        # 浏览器里授权 Cloudflare 账号

cp wrangler.example.jsonc wrangler.jsonc  # 填 App ID、表格 ID、你的域名（这个文件不会被提交）
# 然后设置三个密钥：
npx wrangler secret put FEISHU_APP_SECRET   # 粘贴飞书 App Secret
npx wrangler secret put SITE_PASSWORD       # 你们约定的口令
npx wrangler secret put SESSION_SECRET      # 随便一长串乱码（32 位以上）

npx wrangler deploy
```

`wrangler.jsonc` 的 `routes` 里填上你的自定义域名，部署时 Cloudflare 会自动建好 DNS 记录和 HTTPS 证书，不需要手动解析。

### 方式 B：不装任何东西，在 Cloudflare 网页后台操作

1. Cloudflare 后台 →「Workers 和 Pages」→「创建」→「从 Hello World 开始」，名字填 `trip-shops`，然后部署。
2. 点「编辑代码」，把 `dist/worker.js` 的全部内容粘贴进去，替换掉原来的代码，再点「部署」。
3. 打开「设置」→「变量和机密」，添加：
   - 文本类型：`FEISHU_APP_ID`、`FEISHU_APP_TOKEN`、`FEISHU_TABLE_ID`
   - 机密（Secret）类型：`FEISHU_APP_SECRET`、`SITE_PASSWORD`、`SESSION_SECRET`
4. 打开「设置」→「域和路由」→「添加」→「自定义域」，填你的域名。

## 表格 ID 去哪找

- 表格在「云空间」里：网址 `…/base/XXXX?table=tblYYYY` 里，`XXXX` 就是 `FEISHU_APP_TOKEN`，`tblYYYY` 就是 `FEISHU_TABLE_ID`。
- 表格在「知识库」里（网址是 `/wiki/…`）：wiki 网址里的那串不是 app_token。可以用飞书开放平台的「获取知识空间节点信息」接口查 `obj_token`，那个才是 app_token。

## 哪些东西不能提交

| 内容 | 放在哪 | 能否公开 |
|---|---|---|
| 飞书 App Secret、网站口令、SESSION_SECRET | Cloudflare 机密 / 本地 `.dev.vars` | ❌ 绝不能公开 |
| 表格 app_token、table_id、你的域名 | 本地 `wrangler.jsonc` / Cloudflare 变量 | ⚠️ 不是密码，但别公开 |
| 代码、页面、`wrangler.example.jsonc`、测试数据 | 仓库 | ✅ 可以公开 |

## 本地预览（可选）

```bash
npm test                     # 后端测试（模拟飞书）
node scripts/bundle.mjs      # 改完 public/ 或 src/ 后重新生成 dist/worker.js
node test/serve.mjs          # 用模拟数据在 http://localhost:8787 预览，口令 test-password
```

## 常见问题

- **网页提示「缺少：XXX」**：Cloudflare 里少设了某个变量或机密。
- **「拿不到飞书访问凭证」**：App ID 或 App Secret 填错了，或者应用还没发布。
- **「飞书接口出错 91403 / 1254302」**：应用没有被添加为表格的协作者（见第 1 步第 5 条），或者权限没开通。
- **地图上没有店**：只有填了「位置」的店才会显示。在网页加店时搜一下地点，或者在飞书里填「位置」字段就行。
- **想改口令**：重新设置 `SITE_PASSWORD`。所有人重新输一次新口令就行。
- 地点搜索用的是 OpenStreetMap，搜日文店名或地址更容易搜到。
