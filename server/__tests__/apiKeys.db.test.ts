import { createHash } from 'node:crypto'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  createApiKey,
  deleteApiKey,
  listApiKeys,
  setApiKeyDisabled,
  verifyApiKey
} from '~/server/apiKeys'
import { prisma } from '~/server/db'
import { resetDb } from '~/tests/support/db'

beforeEach(resetDb)

const mustCreate = async (name: string) => {
  const result = await createApiKey({ name, createdBy: 1 })
  if (!result.ok) {
    throw new Error(`创建 API Key 失败: ${result.error}`)
  }
  return result
}

describe('createApiKey', () => {
  it('明文是 slk_ 加 64 位十六进制, 库里只有它的 SHA-256 与开头 12 个字符', async () => {
    const { key, plaintext } = await mustCreate(' touchgal ')
    expect(plaintext).toMatch(/^slk_[0-9a-f]{64}$/)
    expect(key).toMatchObject({
      name: 'touchgal',
      keyPrefix: plaintext.slice(0, 12),
      disabled: false,
      lastUsedAt: null,
      createdBy: 1
    })
    const row = await prisma.api_key.findUniqueOrThrow({
      where: { id: key.id }
    })
    expect(row.key_hash).toBe(
      createHash('sha256').update(plaintext).digest('hex')
    )
    expect(JSON.stringify(row)).not.toContain(plaintext)
  })

  it('每次生成的明文都不同', async () => {
    const first = await mustCreate('a')
    const second = await mustCreate('b')
    expect(second.plaintext).not.toBe(first.plaintext)
  })

  it('名称重复回 name_taken', async () => {
    await mustCreate('touchgal')
    expect(await createApiKey({ name: 'touchgal', createdBy: 1 })).toEqual({
      ok: false,
      error: 'name_taken'
    })
    expect(await prisma.api_key.count()).toBe(1)
  })

  it.each([
    ['空串', '', 'name_invalid'],
    ['纯空白', '   ', 'name_invalid'],
    ['超过 100 个字符', 'a'.repeat(101), 'name_invalid'],
    ['控制台的来源标记', 'dashboard', 'name_reserved']
  ])('拒绝%s的名称', async (_label, name, error) => {
    expect(await createApiKey({ name, createdBy: 1 })).toEqual({
      ok: false,
      error
    })
  })
})

describe('verifyApiKey', () => {
  it('正确的 Bearer 头换回对应的 key', async () => {
    const { key, plaintext } = await mustCreate('touchgal')
    expect(await verifyApiKey(`Bearer ${plaintext}`)).toMatchObject({
      id: key.id,
      name: 'touchgal'
    })
  })

  it.each([
    ['缺失', null],
    ['空串', ''],
    ['不是 Bearer', (key: string) => `Basic ${key}`],
    ['少了前缀', (key: string) => key],
    [
      'key 被改了一位',
      (key: string) =>
        `Bearer ${key.slice(0, -1)}${key.endsWith('0') ? '1' : '0'}`
    ],
    ['后面多了内容', (key: string) => `Bearer ${key} extra`],
    ['格式对但查无此 key', `Bearer slk_${'0'.repeat(64)}`]
  ])('%s时返回 null', async (_label, header) => {
    const { plaintext } = await mustCreate('touchgal')
    const value = typeof header === 'function' ? header(plaintext) : header
    expect(await verifyApiKey(value)).toBeNull()
  })

  it('停用的 key 不通过, 重新启用后恢复', async () => {
    const { key, plaintext } = await mustCreate('touchgal')
    expect(await setApiKeyDisabled(key.id, true)).toBe(true)
    expect(await verifyApiKey(`Bearer ${plaintext}`)).toBeNull()
    expect(await setApiKeyDisabled(key.id, false)).toBe(true)
    expect(await verifyApiKey(`Bearer ${plaintext}`)).not.toBeNull()
  })

  it('删除后的 key 不通过', async () => {
    const { key, plaintext } = await mustCreate('touchgal')
    expect(await deleteApiKey(key.id)).toBe(true)
    expect(await verifyApiKey(`Bearer ${plaintext}`)).toBeNull()
    expect(await deleteApiKey(key.id)).toBe(false)
    expect(await setApiKeyDisabled(key.id, true)).toBe(false)
  })

  it('记下最近使用时间, 一分钟内不重复写', async () => {
    const { key, plaintext } = await mustCreate('touchgal')
    await verifyApiKey(`Bearer ${plaintext}`)
    const first = (
      await prisma.api_key.findUniqueOrThrow({ where: { id: key.id } })
    ).last_used_at
    expect(first).not.toBeNull()

    await verifyApiKey(`Bearer ${plaintext}`)
    const second = (
      await prisma.api_key.findUniqueOrThrow({ where: { id: key.id } })
    ).last_used_at
    expect(second?.getTime()).toBe(first?.getTime())

    // 把上次使用时间拨回两分钟前, 再用一次就会刷新
    const stale = new Date(Date.now() - 120_000)
    await prisma.api_key.update({
      where: { id: key.id },
      data: { last_used_at: stale }
    })
    await verifyApiKey(`Bearer ${plaintext}`)
    const third = (
      await prisma.api_key.findUniqueOrThrow({ where: { id: key.id } })
    ).last_used_at
    expect(third?.getTime()).toBeGreaterThan(stale.getTime())
  })
})

describe('listApiKeys', () => {
  it('按创建顺序列出, 不带密钥摘要', async () => {
    await mustCreate('first')
    await mustCreate('second')
    const keys = await listApiKeys()
    expect(keys.map((key) => key.name)).toEqual(['first', 'second'])
    expect(Object.keys(keys[0])).not.toContain('key_hash')
    expect(Object.keys(keys[0])).not.toContain('keyHash')
  })
})
