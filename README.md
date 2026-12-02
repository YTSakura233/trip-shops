# 🗾 旅行店铺提议网站

把一张飞书多维表格做成和朋友一起选店的网页，部署在 Cloudflare Workers 上。

- 进入网页要输入口令
- 三个视图：🃏 卡片墙、🗺️ 地图、📅 行程看板（可以拖拽排日程）
- 网页上可以：加店、**编辑已有的店**（带封面图、地点搜索）、投票「想去」、把店排进某一天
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

### 首次部署（网页后台）

1. Cloudflare 后台 →「Workers 和 Pages」→「创建」→ Worker →「从 Hello World 开始」，名字填 `trip-shops`（要和 `wrangler.jsonc` 里的 `name` 一致），然后部署。
2. 打开「设置」→「变量和机密」，添加：
   - 文本：`FEISHU_APP_ID`、`FEISHU_APP_TOKEN`、`FEISHU_TABLE_ID`
   - 机密：`FEISHU_APP_SECRET`、`SITE_PASSWORD`、`SESSION_SECRET`
3. 打开「设置」→「域和路由」→「添加」→「自定义域」，填你的域名。DNS 记录和证书会自动配好。

### 自动部署（推荐）：推送到 GitHub 就自动上线

1. 打开这个 Worker →「设置」→「构建」→「连接」，选 GitHub，授权 Cloudflare 访问这个仓库。
2. 仓库选这个，分支选 `main`。构建命令留空，部署命令用默认的 `npx wrangler deploy`，根目录 `/`。
3. 保存。以后每次 `git push` 到 `main`，Cloudflare 都会自动部署，部署记录在「部署」页能看到。

`wrangler.jsonc` 里写了 `"keep_vars": true`，自动部署不会清掉后台设好的变量；机密本来就不会被覆盖。域名在后台绑定，配置文件里不写域名。

### 不想连 GitHub 的话

- 用命令行：`npm install` → `npx wrangler login` → `npx wrangler deploy`
- 或者手动：把 `dist/worker.js`（单文件版，页面已内嵌）粘贴到 Worker 的「编辑代码」里再部署。改了 `public/` 或 `src/` 之后，先跑 `node scripts/bundle.mjs` 重新生成这个文件。

## 表格 ID 去哪找

- 表格在「云空间」里：网址 `…/base/XXXX?table=tblYYYY` 里，`XXXX` 就是 `FEISHU_APP_TOKEN`，`tblYYYY` 就是 `FEISHU_TABLE_ID`。
- 表格在「知识库」里（网址是 `/wiki/…`）：wiki 网址里的那串不是 app_token。可以用飞书开放平台的「获取知识空间节点信息」接口查 `obj_token`，那个才是 app_token。

## 哪些东西不能提交

| 内容 | 放在哪 | 能否公开 |
|---|---|---|
| 飞书 App Secret、网站口令、SESSION_SECRET | Cloudflare「机密」/ 本地 `.dev.vars` | ❌ 绝不能公开 |
| 表格 app_token、table_id、App ID、你的域名 | Cloudflare「变量」和「域和路由」/ 本地 `.dev.vars` | ⚠️ 不是密码，但不放进仓库 |
| 代码、页面、`wrangler.jsonc`、测试数据 | 仓库 | ✅ 可以公开 |

## 版本记录

版本号格式 `Ver. ZZ.27.X.X`，写在 `public/app.js` 开头的 `APP_VERSION`，显示在网页右上角。第三位表示功能更新，第四位表示小修复。

- **ZZ.27.2.0**：网页上可以编辑已有的店（所有字段、换封面、改位置），加店表单增加备注
- **ZZ.27.1.2**：右上角显示版本号
- **ZZ.27.1.1**：修复标签排版（文字不居中、被截断），长类型名对上图标；支持 Cloudflare 自动部署
- **ZZ.27.1.0**：首个版本，包括口令登录、卡片 / 地图 / 行程三个视图、加店、投票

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
