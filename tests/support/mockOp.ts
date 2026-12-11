import { createServer } from 'node:http'
import Provider from 'oidc-provider'
import type { AddressInfo } from 'node:net'

// 进程内的 OIDC Provider，用的是与 kun-touchgal-next 相同的 oidc-provider，
// 关键配置照它的 lib/oidc/provider.ts 对齐：issuer 带 /oidc 前缀、同一张 scope → claims 表、
// sub 是字符串化的用户 id、client_secret_basic、可信一方客户端免同意页。
// 登录交互用 oidc-provider 自带的开发页（任意用户名即登录为该账号），由下面的 authorize 代替浏览器走完。

const MOUNT_PATH = '/oidc'

export interface MockOpAccount {
  name: string
  picture?: string
}

export interface MockOpOptions {
  clientId: string
  clientSecret: string
  redirectUri: string
  // 键是用户 id（即 sub）
  accounts: Record<string, MockOpAccount>
}

export const startMockOp = async (options: MockOpOptions) => {
  const server = createServer()
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  const issuer = `http://127.0.0.1:${port}${MOUNT_PATH}`

  const provider = new Provider(issuer, {
    clients: [
      {
        client_id: options.clientId,
        client_secret: options.clientSecret,
        redirect_uris: [options.redirectUri],
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        scope: 'openid profile email',
        token_endpoint_auth_method: 'client_secret_basic'
      }
    ],
    claims: {
      openid: ['sub'],
      profile: ['name', 'picture', 'profile'],
      email: ['email', 'email_verified']
    },
    findAccount: (_ctx, id) => {
      const account = options.accounts[id]
      if (!account) {
        return undefined
      }
      return {
        accountId: id,
        claims: (_use, scope) => {
          const scopes = new Set(scope.split(' '))
          return {
            sub: id,
            ...(scopes.has('profile')
              ? { name: account.name, picture: account.picture }
              : {})
          }
        }
      }
    },
    features: {
      devInteractions: { enabled: true },
      userinfo: { enabled: true }
    },
    // 可信一方客户端登录后免同意：没有既有授权时直接按请求的 scope 建一份
    async loadExistingGrant(ctx) {
      const { client, session } = ctx.oidc
      if (!client || !session?.accountId) {
        return undefined
      }
      const grantId = session.grantIdFor(client.clientId)
      if (grantId) {
        return ctx.oidc.provider.Grant.find(grantId)
      }
      const grant = new ctx.oidc.provider.Grant({
        clientId: client.clientId,
        accountId: session.accountId
      })
      const scope = ctx.oidc.params?.scope
      if (typeof scope === 'string' && scope) {
        grant.addOIDCScope(scope)
      }
      await grant.save()
      return grant
    }
  })
  const handle = provider.callback()
  server.on('request', (req, res) => {
    if (!req.url?.startsWith(MOUNT_PATH)) {
      res.statusCode = 404
      res.end()
      return
    }
    // 与 express 的 app.use('/oidc', …) 同样的约定：originalUrl 留着完整路径，url 去掉挂载前缀。
    // provider 靠两者之差算出挂载路径，拼进它对外给出的每一个地址
    ;(req as typeof req & { originalUrl?: string }).originalUrl = req.url
    req.url = req.url.slice(MOUNT_PATH.length) || '/'
    void handle(req, res)
  })

  // 代替浏览器：从授权地址出发，在开发登录页以 accountId 登录，一路跟着重定向，
  // 直到被送回依赖方的回调地址，返回那个带 code（或 error）与 state 的完整地址
  const authorize = async (authorizationUrl: URL, accountId: string) => {
    const jar = new Map<string, string>()
    let url = authorizationUrl.href
    let body: string | undefined
    for (let step = 0; step < 12; step++) {
      const response = await fetch(url, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          cookie: [...jar]
            .map(([name, value]) => `${name}=${value}`)
            .join('; '),
          ...(body === undefined
            ? {}
            : { 'content-type': 'application/x-www-form-urlencoded' })
        },
        body,
        redirect: 'manual'
      })
      for (const raw of response.headers.getSetCookie()) {
        const [pair] = raw.split(';')
        const index = pair.indexOf('=')
        jar.set(pair.slice(0, index).trim(), pair.slice(index + 1).trim())
      }
      body = undefined

      const location = response.headers.get('location')
      if (response.status >= 300 && response.status < 400 && location) {
        const next = new URL(location, url)
        if (next.href.startsWith(options.redirectUri)) {
          return next
        }
        url = next.href
        continue
      }
      if (response.status === 200 && url.includes('/interaction/')) {
        body = new URLSearchParams({
          prompt: 'login',
          login: accountId,
          password: 'any'
        }).toString()
        continue
      }
      throw new Error(
        `模拟 OP 的授权流程意外停在 ${response.status} ${url}\n${await response.text()}`
      )
    }
    throw new Error('模拟 OP 的授权流程重定向次数过多')
  }

  const stop = () =>
    new Promise<void>((resolve, reject) => {
      server.closeAllConnections()
      server.close((error) => (error ? reject(error) : resolve()))
    })

  return { issuer, authorize, stop }
}
