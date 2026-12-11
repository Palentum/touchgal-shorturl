import * as z from 'zod'

// 运行期配置的唯一读取口。每次调用现读 process.env、不缓存：解析几个字符串的代价可以忽略，
// 换来的是测试里 vi.stubEnv 立即生效，不需要专门的复位入口。
// 进程启动时 instrumentation.ts 先调一次，配置不全就直接退出，不带着半截配置对外服务。

const parseHttpUrl = (raw: string) => {
  try {
    const url = new URL(raw)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url : null
  } catch {
    return null
  }
}

const required = () => z.string({ error: '未配置' })

// 报错时由 parseEnv 把变量名拼在每条消息前面，这里的文案只写原因
const envSchema = z.object({
  SHORTLINK_DATABASE_URL: required().min(1, '未配置'),
  // 只收源：短链与 OIDC 回调地址都从它拼，带了路径或查询串的值拼出来的地址是错的
  SHORTLINK_PUBLIC_BASE_URL: required().refine(
    (raw) => {
      const url = parseHttpUrl(raw)
      return url !== null && url.pathname === '/' && !url.search && !url.hash
    },
    { error: '必须是 http(s) 的源, 不带路径、查询串与片段' }
  ),
  // issuer 原样保留、不做规范化：它要与 OP 自报的 issuer 逐字相同
  SHORTLINK_OIDC_ISSUER: required().refine(
    (raw) => parseHttpUrl(raw) !== null,
    { error: '必须是 http(s) 地址' }
  ),
  SHORTLINK_OIDC_CLIENT_ID: required().min(1, '未配置'),
  SHORTLINK_OIDC_CLIENT_SECRET: required().min(1, '未配置'),
  // 名单为空等于谁也登不进控制台，只会是漏配，所以至少要有一个
  SHORTLINK_ADMIN_UIDS: required()
    .transform((raw) =>
      raw
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean)
    )
    .refine(
      (parts) =>
        parts.length > 0 &&
        parts.every(
          (part) => /^[1-9]\d*$/.test(part) && Number.isSafeInteger(+part)
        ),
      { error: '必须是逗号分隔的正整数用户 id, 至少一个' }
    )
})

export interface ShortlinkEnv {
  // 本服务对外的源，不带末尾斜杠
  publicBaseUrl: string
  // 会话 cookie 是否带 Secure，跟着对外的源走
  secureCookies: boolean
  oidc: {
    issuer: string
    clientId: string
    clientSecret: string
    redirectUri: string
  }
  // 允许登录控制台的 TouchGal 用户 id
  adminUids: ReadonlySet<number>
}

export const OIDC_CALLBACK_PATH = '/auth/callback'

export const parseEnv = (
  source: Record<string, string | undefined>
): ShortlinkEnv => {
  const parsed = envSchema.safeParse(source)
  if (!parsed.success) {
    const reasons = parsed.error.issues.map(
      (issue) => `${issue.path.join('.')} ${issue.message}`
    )
    throw new Error(`环境变量配置有误: ${reasons.join('; ')}`)
  }
  const data = parsed.data
  const base = new URL(data.SHORTLINK_PUBLIC_BASE_URL)
  return {
    publicBaseUrl: base.origin,
    secureCookies: base.protocol === 'https:',
    oidc: {
      issuer: data.SHORTLINK_OIDC_ISSUER,
      clientId: data.SHORTLINK_OIDC_CLIENT_ID,
      clientSecret: data.SHORTLINK_OIDC_CLIENT_SECRET,
      redirectUri: `${base.origin}${OIDC_CALLBACK_PATH}`
    },
    adminUids: new Set(data.SHORTLINK_ADMIN_UIDS.map(Number))
  }
}

export const getEnv = () => parseEnv(process.env)
