import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import {
  beginLogin,
  completeLogin,
  decodeLoginTx,
  encodeLoginTx
} from '~/server/oidc'
import { startMockOp } from '~/tests/support/mockOp'
import {
  TEST_ADMIN_UID,
  TEST_NON_ADMIN_UID,
  TEST_OIDC_CLIENT_ID,
  TEST_OIDC_CLIENT_SECRET,
  TEST_PUBLIC_BASE_URL
} from '~/tests/support/testEnv'

// 对着进程内的 oidc-provider（与 kun-touchgal-next 同一个库、同样的 /oidc 挂载与 claims 配置）
// 跑真实的授权码流程：discovery、授权地址、换令牌、id_token 验签、userinfo 全部走网络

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
        picture: 'https://img.example.com/kun.avif'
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

describe('beginLogin', () => {
  it('授权地址指向 discovery 给出的端点, 带齐 PKCE / state / nonce', async () => {
    const { url, tx } = await beginLogin()
    expect(`${url.origin}${url.pathname}`).toBe(`${op.issuer}/auth`)
    const params = url.searchParams
    expect(params.get('client_id')).toBe(TEST_OIDC_CLIENT_ID)
    expect(params.get('response_type')).toBe('code')
    expect(params.get('redirect_uri')).toBe(REDIRECT_URI)
    expect(params.get('scope')).toBe('openid profile')
    expect(params.get('code_challenge_method')).toBe('S256')
    expect(params.get('code_challenge')).toBeTruthy()
    expect(params.get('state')).toBe(tx.state)
    expect(params.get('nonce')).toBe(tx.nonce)
    // 校验值本身不出现在发给浏览器的地址里
    expect(url.href).not.toContain(tx.codeVerifier)
  })

  it('每次发起都换一组随机值', async () => {
    const first = await beginLogin()
    const second = await beginLogin()
    expect(second.tx.state).not.toBe(first.tx.state)
    expect(second.tx.nonce).not.toBe(first.tx.nonce)
    expect(second.tx.codeVerifier).not.toBe(first.tx.codeVerifier)
  })
})

describe('completeLogin', () => {
  it('名单内的账号: 返回管理员身份, 名称与头像取自 userinfo', async () => {
    const { url, tx } = await beginLogin()
    const callback = await op.authorize(url, String(TEST_ADMIN_UID))
    expect(await completeLogin(callback.searchParams, tx)).toEqual({
      kind: 'admin',
      identity: {
        uid: TEST_ADMIN_UID,
        name: '鲲',
        avatar: 'https://img.example.com/kun.avif'
      }
    })
  })

  it('认证通过但不在名单内的账号: 判为 forbidden', async () => {
    const { url, tx } = await beginLogin()
    const callback = await op.authorize(url, String(TEST_NON_ADMIN_UID))
    expect(await completeLogin(callback.searchParams, tx)).toEqual({
      kind: 'forbidden',
      uid: TEST_NON_ADMIN_UID
    })
  })

  it('没有头像的账号 avatar 为空串', async () => {
    vi.stubEnv('SHORTLINK_ADMIN_UIDS', String(TEST_NON_ADMIN_UID))
    try {
      const { url, tx } = await beginLogin()
      const callback = await op.authorize(url, String(TEST_NON_ADMIN_UID))
      expect(await completeLogin(callback.searchParams, tx)).toEqual({
        kind: 'admin',
        identity: { uid: TEST_NON_ADMIN_UID, name: '路人', avatar: '' }
      })
    } finally {
      vi.stubEnv('SHORTLINK_ADMIN_UIDS', `${TEST_ADMIN_UID},42`)
    }
  })

  it('state 对不上 (回调不属于这次登录): 拒绝', async () => {
    const { url, tx } = await beginLogin()
    const callback = await op.authorize(url, String(TEST_ADMIN_UID))
    await expect(
      completeLogin(callback.searchParams, { ...tx, state: 'someone-else' })
    ).rejects.toThrow()
  })

  it('nonce 对不上 (id_token 不是为这次登录签发的): 拒绝', async () => {
    const { url, tx } = await beginLogin()
    const callback = await op.authorize(url, String(TEST_ADMIN_UID))
    await expect(
      completeLogin(callback.searchParams, { ...tx, nonce: 'someone-else' })
    ).rejects.toThrow()
  })

  it('PKCE 校验值对不上 (授权码被别处截走): 令牌端点拒绝', async () => {
    const { url, tx } = await beginLogin()
    const callback = await op.authorize(url, String(TEST_ADMIN_UID))
    const other = await beginLogin()
    await expect(
      completeLogin(callback.searchParams, {
        ...tx,
        codeVerifier: other.tx.codeVerifier
      })
    ).rejects.toThrow()
  })

  it('授权码只能用一次', async () => {
    const { url, tx } = await beginLogin()
    const callback = await op.authorize(url, String(TEST_ADMIN_UID))
    await completeLogin(callback.searchParams, tx)
    await expect(completeLogin(callback.searchParams, tx)).rejects.toThrow()
  })

  it('OP 回了 error (用户取消授权等): 拒绝', async () => {
    const { tx } = await beginLogin()
    const params = new URLSearchParams({
      error: 'access_denied',
      error_description: 'End-User aborted interaction',
      state: tx.state,
      iss: op.issuer
    })
    await expect(completeLogin(params, tx)).rejects.toThrow()
  })

  it('回调里既没有 code 也没有 error: 拒绝', async () => {
    const { tx } = await beginLogin()
    await expect(
      completeLogin(new URLSearchParams({ state: tx.state }), tx)
    ).rejects.toThrow()
  })
})

describe('登录事务的 cookie 编解码', () => {
  it('往返不丢值', () => {
    const tx = { state: 's', nonce: 'n', codeVerifier: 'v' }
    expect(decodeLoginTx(encodeLoginTx(tx))).toEqual(tx)
  })

  it.each([
    ['缺失', undefined],
    ['空串', ''],
    ['不是 base64url 的 JSON', '%%%'],
    ['JSON 但不是对象', Buffer.from('"x"').toString('base64url')],
    ['null', Buffer.from('null').toString('base64url')],
    [
      '字段不全',
      Buffer.from(JSON.stringify({ state: 's', nonce: 'n' })).toString(
        'base64url'
      )
    ],
    [
      '字段类型不对',
      Buffer.from(
        JSON.stringify({ state: 1, nonce: 'n', codeVerifier: 'v' })
      ).toString('base64url')
    ]
  ])('%s的 cookie 解析为 null', (_label, raw) => {
    expect(decodeLoginTx(raw)).toBeNull()
  })
})
