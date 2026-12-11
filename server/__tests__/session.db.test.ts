import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '~/server/db'
import {
  SESSION_TTL_SECONDS,
  createSession,
  destroySession,
  resolveSession
} from '~/server/session'
import { resetDb } from '~/tests/support/db'
import { TEST_ADMIN_UID } from '~/tests/support/testEnv'

beforeEach(resetDb)
afterEach(() => {
  vi.unstubAllEnvs()
})

const admin = { uid: TEST_ADMIN_UID, name: '鲲', avatar: 'https://a/b.avif' }

describe('会话', () => {
  it('建立之后凭令牌换回身份', async () => {
    const token = await createSession(admin)
    expect(await resolveSession(token)).toEqual(admin)
  })

  it('库里不存令牌本身, 有效期是 7 天', async () => {
    const before = Date.now()
    const token = await createSession(admin)
    const rows = await prisma.admin_session.findMany()
    expect(rows).toHaveLength(1)
    expect(rows[0].id).toMatch(/^[0-9a-f]{64}$/)
    expect(JSON.stringify(rows[0])).not.toContain(token)
    const ttl = rows[0].expires_at.getTime() - before
    expect(ttl).toBeGreaterThanOrEqual(SESSION_TTL_SECONDS * 1000 - 5)
    expect(ttl).toBeLessThanOrEqual(SESSION_TTL_SECONDS * 1000 + 5000)
  })

  it.each([
    ['没有 cookie', undefined],
    ['空串', ''],
    ['不认识的令牌', 'not-a-real-token']
  ])('%s时没有身份', async (_label, token) => {
    await createSession(admin)
    expect(await resolveSession(token)).toBeNull()
  })

  it('拿库里存的摘要当令牌用不了', async () => {
    await createSession(admin)
    const [row] = await prisma.admin_session.findMany()
    expect(await resolveSession(row.id)).toBeNull()
  })

  it('过期的会话失效', async () => {
    const token = await createSession(admin)
    await prisma.admin_session.updateMany({
      data: { expires_at: new Date(Date.now() - 1000) }
    })
    expect(await resolveSession(token)).toBeNull()
  })

  it('uid 被移出管理员名单后, 没过期的会话也立即失效', async () => {
    const token = await createSession(admin)
    expect(await resolveSession(token)).not.toBeNull()
    vi.stubEnv('SHORTLINK_ADMIN_UIDS', '42')
    expect(await resolveSession(token)).toBeNull()
  })

  it('登出只销毁自己这一个会话', async () => {
    const mine = await createSession(admin)
    const other = await createSession(admin)
    await destroySession(mine)
    expect(await resolveSession(mine)).toBeNull()
    expect(await resolveSession(other)).toEqual(admin)
    // 没有 cookie 时登出是空操作
    await destroySession(undefined)
    expect(await prisma.admin_session.count()).toBe(1)
  })

  it('新登录顺手清掉已过期的行', async () => {
    await createSession(admin)
    await prisma.admin_session.updateMany({
      data: { expires_at: new Date(Date.now() - 1000) }
    })
    const fresh = await createSession(admin)
    expect(await prisma.admin_session.count()).toBe(1)
    expect(await resolveSession(fresh)).toEqual(admin)
  })
})
