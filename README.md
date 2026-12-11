# touchgal-shorturl

TouchGal 的短链服务。[kun-touchgal-next](https://github.com/KunMoe/kun-touchgal-next) 通过 S2S API 生成短链，管理员用 TouchGal 账号（OIDC）登录控制台管理短链与 API Key。设计参考 [nextmoe-link-shortener](https://github.com/next-moe/nextmoe-link-shortener)，S2S 接口的路径与字段与它保持一致。

## 功能

| 入口                                         | 说明                                                                                             |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `GET /s/{alias}`                             | 短链跳转。启用中 → `302`；已停用 → `410`；不存在 → `404`。每次跳转累计访问次数并记录最近访问时间 |
| `POST /api/s2s/links`                        | 创建（或复用）短链，Bearer API Key 鉴权                                                          |
| `GET /api/s2s/links/{alias}`                 | 按别名查询短链，Bearer API Key 鉴权                                                              |
| `/dash`                                      | 控制台：短链的搜索、筛选、新建、编辑、停用、删除                                                 |
| `/keys`                                      | 控制台：API Key 的创建、停用、删除                                                               |
| `GET /api/auth/login` → `GET /auth/callback` | TouchGal OIDC 登录（授权码 + PKCE）                                                              |

控制台只有管理员能进：登录后拿到的 OIDC `sub`（即 TouchGal 用户 id）必须在 `SHORTLINK_ADMIN_UIDS` 名单内。名单在每次请求时复核，从名单里移除某个 id 并重启后，他尚未过期的会话立即失效。

## 技术栈

Next.js 16（App Router）· React 19 · TypeScript · Prisma 7 + PostgreSQL · Tailwind CSS v4 · openid-client · Vitest。包管理器是 pnpm，Node.js ≥ 22.12。

```
app/                  页面、Server Action 与 Route Handler
  (console)/          控制台（/dash、/keys），每个页面与 Action 都先 requireAdmin()
  api/auth/login/     发起 OIDC 登录
  auth/callback/      OIDC 回调
  api/s2s/links/      S2S 接口
  s/[alias]/          短链跳转
components/           控制台组件
constants/            前后端共用的取值规则与文案
server/               服务层：env / db / links / apiKeys / session / oidc
prisma/               schema 与迁移
tests/support/        测试支撑（进程内 OIDC Provider、测试库准备）
```

三张表：`short_link`、`api_key`（只存 SHA-256）、`admin_session`（只存会话令牌的 SHA-256）。不依赖 Redis。

## 本地开发

```bash
pnpm install
cp .env.example .env        # 按下文填写
pnpm db:up                  # docker compose 起 Postgres（127.0.0.1:54329）
pnpm db:migrate             # prisma migrate deploy
pnpm dev                    # http://127.0.0.1:3100
```

登录需要一个可用的 TouchGal（本地跑 kun-touchgal-next 的 `pnpm dev` 即可，issuer 为 `http://127.0.0.1:3000/oidc`）。

## 在 TouchGal 注册 OIDC 客户端

用超级管理员账号打开 TouchGal 后台的 OIDC 应用页（`/admin/oidc`），新建应用：

| 字段                   | 值                                          |
| ---------------------- | ------------------------------------------- |
| 客户端认证方式         | `client_secret_basic`                       |
| 回调地址 redirect_uris | `<SHORTLINK_PUBLIC_BASE_URL>/auth/callback` |
| 允许的 Scope           | `openid`、`profile`                         |
| 可信第一方             | 建议开启，登录时跳过同意页                  |

创建后把 `client_id` 与只展示一次的 `client_secret` 填进本服务的环境变量。

## 环境变量

| 变量                           | 说明                                                                                                                               |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| `SHORTLINK_DATABASE_URL`       | Postgres 连接串                                                                                                                    |
| `SHORTLINK_PUBLIC_BASE_URL`    | 本服务对外的源，如 `https://s.example.com`（不带路径与末尾斜杠）。短链地址与 OIDC 回调地址由它拼出；为 https 时 cookie 带 `Secure` |
| `SHORTLINK_OIDC_ISSUER`        | TouchGal 的 OIDC issuer，须与 kun-touchgal-next 的 `OIDC_ISSUER` 逐字相同（带 `/oidc`）                                            |
| `SHORTLINK_OIDC_CLIENT_ID`     | 上一步得到的 client id                                                                                                             |
| `SHORTLINK_OIDC_CLIENT_SECRET` | 上一步得到的 client secret                                                                                                         |
| `SHORTLINK_ADMIN_UIDS`         | 允许登录控制台的 TouchGal 用户 id，逗号分隔，至少一个                                                                              |

六项全部必填。进程启动时会校验，缺失或格式不对会打印原因并以退出码 1 退出。

## S2S API（kun-touchgal-next 接入）

先在控制台 `/keys` 创建一个 API Key（明文 `slk_…` 只显示一次）。所有请求带 `Authorization: Bearer slk_…`。

### 创建短链

```
POST /api/s2s/links
Content-Type: application/json

{ "destination_url": "https://example.com/some/long/path", "alias": "", "description": "touchgal share", "reuse": true }
```

| 字段              | 必填 | 说明                                                                                            |
| ----------------- | ---- | ----------------------------------------------------------------------------------------------- |
| `destination_url` | 是   | `http(s)` 完整地址，≤ 2048 字符。落库前归一为规范写法                                           |
| `alias`           | 否   | 自定义别名，4-32 位 `[A-Za-z0-9_-]`。留空则生成 6 位随机别名（不含易混字符）                    |
| `description`     | 否   | 备注，≤ 500 字符                                                                                |
| `reuse`           | 否   | 默认 `true`：未指定别名时，若已有指向同一目标的启用中短链，直接返回它（`reused: true`）而不新建 |

成功返回 `200`：

```json
{
  "id": 1,
  "alias": "aB3kZ9",
  "short_url": "https://s.example.com/s/aB3kZ9",
  "destination_url": "https://example.com/some/long/path",
  "description": "touchgal share",
  "status": 0,
  "visit_count": 0,
  "last_visited_at": null,
  "created_by": 0,
  "created_via": "touchgal",
  "created_at": "2026-12-12T00:00:00.000Z",
  "reused": false
}
```

`status`：`0` 启用，`1` 停用。`created_via` 是所用 API Key 的名称（控制台创建的为 `dashboard`）。

### 查询短链

```
GET /api/s2s/links/{alias}
```

返回同上（不含 `reused`）。

### 错误

错误应答的 body 是 `{ "message": "…" }`。

| 状态码 | 含义                                                                                            |
| ------ | ----------------------------------------------------------------------------------------------- |
| `400`  | 请求体不是 JSON                                                                                 |
| `401`  | API Key 缺失、无效或已停用                                                                      |
| `404`  | 别名不存在（仅查询接口）                                                                        |
| `409`  | 自定义别名已被占用                                                                              |
| `422`  | 字段不合法，或带了不支持的字段（如参考项目里的 `expires_at` / `max_visits` / `forward_params`） |

### 在 kun-touchgal-next 里调用

kun-touchgal-next 的服务端出站请求统一走 `kunOutboundFetch`：

```ts
import { kunOutboundFetch } from '~/lib/http/kunOutboundFetch'

export const createShortLink = async (destinationUrl: string) => {
  const response = await kunOutboundFetch(
    `${process.env.KUN_SHORTLINK_BASE_URL}/api/s2s/links`,
    {
      method: 'POST',
      headers: {
        authorization: `Bearer ${process.env.KUN_SHORTLINK_API_KEY}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ destination_url: destinationUrl }),
      timeoutMs: 5000
    }
  )
  if (!response.ok) {
    throw new Error(`短链服务返回 ${response.status}`)
  }
  const link = (await response.json()) as { short_url: string }
  return link.short_url
}
```

示例里的两个环境变量名只是示意，接入时按 kun-touchgal-next 的约定在 `validations/env-schema.ts` 声明。

## 测试

```bash
pnpm test         # 单元测试，不需要数据库；OIDC 全流程对着进程内的 oidc-provider 跑
pnpm db:up        # 集成测试需要 compose 起的 Postgres
pnpm test:db      # 重建 shortlink_test 库、执行迁移，再跑 *.db.test.ts
pnpm typecheck
pnpm lint
```

集成测试用独立的 `shortlink_test` 库，不动开发库 `shortlink`。

## 部署

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm db:migrate
pnpm start        # 监听 127.0.0.1:3100，前面放反向代理终结 TLS
```

- 反向代理必须把原始 `Host` 传给应用（nginx：`proxy_set_header Host $host;`）。控制台的写操作是 Server Action，Next.js 会比对请求的 `Origin` 与 `X-Forwarded-Host`（没有时取 `Host`）来防 CSRF，两者不一致时请求会被拒绝。
- `SHORTLINK_PUBLIC_BASE_URL` 必须是用户实际访问的 https 源，并与 TouchGal 里登记的回调地址一致。
- `robots.txt` 整站 `Disallow: /`：控制台没有公开内容，爬虫顺着短链走还会虚增访问计数。
