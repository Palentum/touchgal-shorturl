import * as client from 'openid-client'
import { getEnv } from './env'
import type { AdminIdentity } from './session'

// TouchGal OIDC 的依赖方（RP）。授权码流程 + PKCE + state + nonce，
// 客户端认证用 client_secret_basic（TouchGal 后台创建客户端时的默认方式）。
// 端点全部来自 issuer 的 discovery 文档，这里不写死任何地址。

export const LOGIN_TX_COOKIE = 'shortlink_oidc_tx'
export const LOGIN_TX_TTL_SECONDS = 10 * 60

// 一次登录往返里要带回来的三个随机值，由发起登录的浏览器经 httpOnly cookie 保管
export interface LoginTransaction {
  state: string
  nonce: string
  codeVerifier: string
}

let discovered: Promise<client.Configuration> | undefined

// discovery 结果按进程缓存，首次登录时才取：TouchGal 暂时不可用不该拖住本服务启动
// （跳转与 S2S 不依赖它）。失败不留缓存，下一次登录重试
const getConfig = () => {
  discovered ??= discover().catch((error: unknown) => {
    discovered = undefined
    throw error
  })
  return discovered
}

const discover = () => {
  const { issuer, clientId, clientSecret } = getEnv().oidc
  const server = new URL(issuer)
  return client.discovery(
    server,
    clientId,
    undefined,
    client.ClientSecretBasic(clientSecret),
    // openid-client 默认只许 https；issuer 配成 http 只会是本地联调
    server.protocol === 'http:'
      ? { execute: [client.allowInsecureRequests] }
      : undefined
  )
}

export const beginLogin = async () => {
  const config = await getConfig()
  const tx: LoginTransaction = {
    state: client.randomState(),
    nonce: client.randomNonce(),
    codeVerifier: client.randomPKCECodeVerifier()
  }
  const url = client.buildAuthorizationUrl(config, {
    redirect_uri: getEnv().oidc.redirectUri,
    scope: 'openid profile',
    state: tx.state,
    nonce: tx.nonce,
    code_challenge: await client.calculatePKCECodeChallenge(tx.codeVerifier),
    code_challenge_method: 'S256'
  })
  return { url, tx }
}

export type LoginOutcome =
  | { kind: 'admin'; identity: AdminIdentity }
  // 身份认证通过，但不在管理员名单里
  | { kind: 'forbidden'; uid: number }

// TouchGal 的 sub 是字符串化的用户 id
const parseUid = (sub: string) =>
  /^[1-9]\d*$/.test(sub) && Number.isSafeInteger(Number(sub))
    ? Number(sub)
    : null

// 处理 OP 回调：用授权码换令牌并校验 id_token（签名、iss、aud、exp、nonce），再判定是否管理员。
// 协议层面的任何失败（state 对不上、OP 回了 error、换令牌被拒、验签不过）都以异常抛出
export const completeLogin = async (
  callbackParams: URLSearchParams,
  tx: LoginTransaction
): Promise<LoginOutcome> => {
  const env = getEnv()
  const config = await getConfig()
  // openid-client 把 currentUrl 去掉查询串后当作 redirect_uri 发给令牌端点。反向代理后面
  // 请求自己的 URL 是内网地址，所以用配置的回调地址接上回调带来的参数，不用 request.url
  const currentUrl = new URL(env.oidc.redirectUri)
  currentUrl.search = callbackParams.toString()

  const tokens = await client.authorizationCodeGrant(config, currentUrl, {
    pkceCodeVerifier: tx.codeVerifier,
    expectedState: tx.state,
    expectedNonce: tx.nonce,
    idTokenExpected: true
  })
  const claims = tokens.claims()
  if (!claims) {
    throw new Error('令牌响应里没有 id_token')
  }
  const uid = parseUid(claims.sub)
  if (uid === null) {
    throw new Error(`id_token 的 sub 不是用户 id: ${claims.sub}`)
  }
  if (!env.adminUids.has(uid)) {
    return { kind: 'forbidden', uid }
  }

  // 授权码流程下 name / picture 不在 id_token 里（oidc-provider 默认只经 userinfo 下发）
  const profile = await client.fetchUserInfo(
    config,
    tokens.access_token,
    claims.sub
  )
  return {
    kind: 'admin',
    identity: {
      uid,
      // 客户端没被授予 profile scope 时 userinfo 里没有 name
      name: typeof profile.name === 'string' ? profile.name : `UID ${uid}`,
      avatar: typeof profile.picture === 'string' ? profile.picture : ''
    }
  }
}

export const encodeLoginTx = (tx: LoginTransaction) =>
  Buffer.from(JSON.stringify(tx)).toString('base64url')

export const decodeLoginTx = (
  raw: string | undefined
): LoginTransaction | null => {
  if (!raw) {
    return null
  }
  try {
    const value: unknown = JSON.parse(
      Buffer.from(raw, 'base64url').toString('utf8')
    )
    if (typeof value !== 'object' || value === null) {
      return null
    }
    const { state, nonce, codeVerifier } = value as Record<string, unknown>
    return typeof state === 'string' &&
      typeof nonce === 'string' &&
      typeof codeVerifier === 'string'
      ? { state, nonce, codeVerifier }
      : null
  } catch {
    return null
  }
}
