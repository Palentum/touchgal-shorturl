import { describe, expect, it } from 'vitest'
import { parseEnv } from '~/server/env'

const valid = {
  SHORTLINK_DATABASE_URL: 'postgres://u:p@127.0.0.1:5432/db',
  SHORTLINK_PUBLIC_BASE_URL: 'https://s.example.com',
  SHORTLINK_OIDC_ISSUER: 'https://www.example.com/oidc',
  SHORTLINK_OIDC_CLIENT_ID: 'touchgal_abc',
  SHORTLINK_OIDC_CLIENT_SECRET: 'secret',
  SHORTLINK_ADMIN_UIDS: '1, 2,30'
}

describe('parseEnv', () => {
  it('解析出对外的源、回调地址与管理员名单', () => {
    const env = parseEnv(valid)
    expect(env.publicBaseUrl).toBe('https://s.example.com')
    expect(env.secureCookies).toBe(true)
    expect(env.oidc).toEqual({
      issuer: 'https://www.example.com/oidc',
      clientId: 'touchgal_abc',
      clientSecret: 'secret',
      redirectUri: 'https://s.example.com/auth/callback'
    })
    expect([...env.adminUids]).toEqual([1, 2, 30])
  })

  it('对外的源带末尾斜杠时照样只取源', () => {
    const env = parseEnv({
      ...valid,
      SHORTLINK_PUBLIC_BASE_URL: 'http://127.0.0.1:3100/'
    })
    expect(env.publicBaseUrl).toBe('http://127.0.0.1:3100')
    expect(env.oidc.redirectUri).toBe('http://127.0.0.1:3100/auth/callback')
  })

  it('http 的源不给 cookie 加 Secure', () => {
    const env = parseEnv({
      ...valid,
      SHORTLINK_PUBLIC_BASE_URL: 'http://127.0.0.1:3100'
    })
    expect(env.secureCookies).toBe(false)
  })

  it('issuer 原样保留, 不补斜杠也不改写', () => {
    const env = parseEnv({
      ...valid,
      SHORTLINK_OIDC_ISSUER: 'https://www.example.com'
    })
    expect(env.oidc.issuer).toBe('https://www.example.com')
  })

  it.each([
    ['带路径', 'https://s.example.com/short'],
    ['带查询串', 'https://s.example.com/?a=1'],
    ['不是 http(s)', 'ftp://s.example.com'],
    ['不是地址', 'not a url']
  ])('拒绝%s的对外源', (_label, value) => {
    expect(() =>
      parseEnv({ ...valid, SHORTLINK_PUBLIC_BASE_URL: value })
    ).toThrow(/SHORTLINK_PUBLIC_BASE_URL/)
  })

  it.each([
    ['空名单', ''],
    ['只有分隔符', ' , '],
    ['含非数字', '1,abc'],
    ['含 0', '0'],
    ['含负数', '-3'],
    ['含小数', '1.5'],
    ['超出安全整数', '99999999999999999999']
  ])('拒绝%s的管理员名单', (_label, value) => {
    expect(() => parseEnv({ ...valid, SHORTLINK_ADMIN_UIDS: value })).toThrow(
      /SHORTLINK_ADMIN_UIDS/
    )
  })

  it.each([
    'SHORTLINK_DATABASE_URL',
    'SHORTLINK_PUBLIC_BASE_URL',
    'SHORTLINK_OIDC_ISSUER',
    'SHORTLINK_OIDC_CLIENT_ID',
    'SHORTLINK_OIDC_CLIENT_SECRET',
    'SHORTLINK_ADMIN_UIDS'
  ] as const)('缺少 %s 时报错并点名这个变量', (name) => {
    const source: Record<string, string | undefined> = { ...valid }
    delete source[name]
    expect(() => parseEnv(source)).toThrow(new RegExp(name))
  })

  it('一次列出全部问题, 而不是只报第一个', () => {
    expect(() => parseEnv({})).toThrow(
      /SHORTLINK_DATABASE_URL.*SHORTLINK_ADMIN_UIDS/s
    )
  })
})
