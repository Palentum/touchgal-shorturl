import { NextRequest } from 'next/server'
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest'
import { GET as startLogin } from '~/app/api/auth/login/route'
import { GET as handleCallback } from '~/app/auth/callback/route'
import { prisma } from '~/server/db'
import { resolveSession } from '~/server/session'
import { resetDb } from '~/tests/support/db'
import { startMockOp } from '~/tests/support/mockOp'
import {
  TEST_ADMIN_UID,
  TEST_NON_ADMIN_UID,
  TEST_OIDC_CLIENT_ID,
  TEST_OIDC_CLIENT_SECRET,
  TEST_PUBLIC_BASE_URL
} from '~/tests/support/testEnv'

// 登录的两个路由连同会话落库一起走：进程内 OP 扮演 TouchGal，这里扮演浏览器（带着 cookie 来回）

const REDIRECT_URI = `${TEST_PUBLIC_BASE_URL}/auth/callback`

let op: Awaited<ReturnType<typeof startMockOp>>

beforeAll(async () => {
  op = await startMockOp({
    clientId: TEST_OIDC_CLIENT_ID,
    clientSecret: TEST_OIDC_CLIENT_SECRET,
    redirectUri: REDIRECT_URI,
    accounts: {
      [TEST_ADMIN_UID]: {
        name: '鲲',
        picture: 'https://img.example.com/k.avif'
      },
      [TEST_NON_ADMIN_UID]: { name: '路人' }
    }
  })
  vi.stubEnv('SHORTLINK_OIDC_ISSUER', op.issuer)
})

afterAll(async () => {
  vi.unstubAllEnvs()
  await op.stop()
})

beforeEach(resetDb)

// 取出应答里某个 cookie 的 Set-Cookie 原文
const setCookie = (response: Response, name: string) =>
  response.headers.getSetCookie().find((raw) => raw.startsWith(`${name}=`))

const cookieValue = (raw: string | undefined) =>
  raw?.split(';')[0].split('=').slice(1).join('=') ?? ''

// 发起登录，返回授权地址与浏览器此刻持有的登录事务 cookie
const begin = async () => {
  const response = await startLogin()
  const txCookie = setCookie(response, 'shortlink_oidc_tx')
  return {
    response,
    authorizationUrl: new URL(response.headers.get('location') as string),
    txCookie,
    tx: cookieValue(txCookie)
  }
}

const callback = (url: URL, tx: string | null) =>
  handleCallback(
    new NextRequest(url, {
      headers: tx === null ? {} : { cookie: `shortlink_oidc_tx=${tx}` }
    })
  )

describe('GET /api/auth/login', () => {
  it('把浏览器送去 OP 的授权端点, 登录事务放进只发往回调地址的 httpOnly cookie', async () => {
    const { response, authorizationUrl, txCookie } = await begin()
    expect(response.status).toBe(307)
    expect(authorizationUrl.href.startsWith(`${op.issuer}/auth?`)).toBe(true)
    expect(authorizationUrl.searchParams.get('redirect_uri')).toBe(REDIRECT_URI)
    expect(txCookie).toMatch(/; Path=\/auth\/callback/i)
    expect(txCookie).toMatch(/; HttpOnly/i)
    expect(txCookie).toMatch(/; SameSite=lax/i)
    expect(txCookie).toMatch(/; Max-Age=600/i)
    // 测试环境的对外源是 http, 不带 Secure
    expect(txCookie).not.toMatch(/; Secure/i)
  })

  it('OP 不可达时回到首页并提示, 不抛 500', async () => {
    vi.stubEnv('SHORTLINK_OIDC_ISSUER', 'http://127.0.0.1:9/oidc')
    vi.resetModules()
    try {
      const { GET } = await import('~/app/api/auth/login/route')
      const response = await GET()
      expect(response.headers.get('location')).toBe(
        `${TEST_PUBLIC_BASE_URL}/?error=login_unavailable`
      )
    } finally {
      vi.stubEnv('SHORTLINK_OIDC_ISSUER', op.issuer)
    }
  })
})

describe('GET /auth/callback', () => {
  it('管理员: 建立会话, 写入会话 cookie, 跳到控制台', async () => {
    const { authorizationUrl, tx } = await begin()
    const back = await op.authorize(authorizationUrl, String(TEST_ADMIN_UID))
    const response = await callback(back, tx)

    expect(response.headers.get('location')).toBe(
      `${TEST_PUBLIC_BASE_URL}/dash`
    )
    const sessionCookie = setCookie(response, 'shortlink_session')
    expect(sessionCookie).toMatch(/; Path=\//i)
    expect(sessionCookie).toMatch(/; HttpOnly/i)
    expect(sessionCookie).toMatch(/; SameSite=lax/i)
    expect(sessionCookie).toMatch(/; Max-Age=604800/i)
    expect(await resolveSession(cookieValue(sessionCookie))).toEqual({
      uid: TEST_ADMIN_UID,
      name: '鲲',
      avatar: 'https://img.example.com/k.avif'
    })
    // 登录事务用完即清
    expect(setCookie(response, 'shortlink_oidc_tx')).toMatch(/; Max-Age=0/i)
  })

  it('非管理员: 认证通过也不建会话, 回首页提示无权限', async () => {
    const { authorizationUrl, tx } = await begin()
    const back = await op.authorize(
      authorizationUrl,
      String(TEST_NON_ADMIN_UID)
    )
    const response = await callback(back, tx)

    expect(response.headers.get('location')).toBe(
      `${TEST_PUBLIC_BASE_URL}/?error=forbidden`
    )
    expect(setCookie(response, 'shortlink_session')).toBeUndefined()
    expect(await prisma.admin_session.count()).toBe(0)
  })

  it('浏览器没带登录事务 cookie (回调不是它发起的): 拒绝', async () => {
    const { authorizationUrl } = await begin()
    const back = await op.authorize(authorizationUrl, String(TEST_ADMIN_UID))
    const response = await callback(back, null)

    expect(response.headers.get('location')).toBe(
      `${TEST_PUBLIC_BASE_URL}/?error=login_failed`
    )
    expect(await prisma.admin_session.count()).toBe(0)
  })

  it('拿别人那次登录的回调地址来用 (state 对不上): 拒绝', async () => {
    const attacker = await begin()
    const victim = await begin()
    const attackerBack = await op.authorize(
      attacker.authorizationUrl,
      String(TEST_ADMIN_UID)
    )
    const response = await callback(attackerBack, victim.tx)

    expect(response.headers.get('location')).toBe(
      `${TEST_PUBLIC_BASE_URL}/?error=login_failed`
    )
    expect(setCookie(response, 'shortlink_session')).toBeUndefined()
    expect(await prisma.admin_session.count()).toBe(0)
  })

  it('用户在 OP 取消授权: 回首页提示登录失败', async () => {
    const { tx, authorizationUrl } = await begin()
    const back = new URL(REDIRECT_URI)
    back.searchParams.set('error', 'access_denied')
    back.searchParams.set(
      'state',
      authorizationUrl.searchParams.get('state') as string
    )
    const response = await callback(back, tx)

    expect(response.headers.get('location')).toBe(
      `${TEST_PUBLIC_BASE_URL}/?error=login_failed`
    )
    expect(await prisma.admin_session.count()).toBe(0)
  })

  it('同一个回调地址重放第二次: 授权码已用过, 拒绝', async () => {
    const { authorizationUrl, tx } = await begin()
    const back = await op.authorize(authorizationUrl, String(TEST_ADMIN_UID))
    await callback(back, tx)
    const replay = await callback(back, tx)

    expect(replay.headers.get('location')).toBe(
      `${TEST_PUBLIC_BASE_URL}/?error=login_failed`
    )
    expect(await prisma.admin_session.count()).toBe(1)
  })
})
