import { beforeEach, describe, expect, it } from 'vitest'
import { GET } from '~/app/s/[alias]/route'
import { DASHBOARD_SOURCE, LINK_STATUS } from '~/constants/link'
import { createLink, getLinkByAlias, updateLink } from '~/server/links'
import { resetDb } from '~/tests/support/db'
import { TEST_PUBLIC_BASE_URL } from '~/tests/support/testEnv'

beforeEach(resetDb)

const visit = (alias: string) =>
  GET(new Request(`${TEST_PUBLIC_BASE_URL}/s/${alias}`), {
    params: Promise.resolve({ alias })
  })

const seed = async (alias: string, destinationUrl: string) => {
  const result = await createLink({
    destinationUrl,
    alias,
    createdBy: 1,
    createdVia: DASHBOARD_SOURCE
  })
  if (!result.ok) {
    throw new Error(`准备短链失败: ${result.error}`)
  }
  return result.link
}

describe('GET /s/[alias]', () => {
  it('302 到目标地址, 不许缓存, 并计一次访问', async () => {
    await seed('jump-1', 'https://example.com/landing?from=touchgal#top')
    const response = await visit('jump-1')
    expect(response.status).toBe(302)
    expect(response.headers.get('location')).toBe(
      'https://example.com/landing?from=touchgal#top'
    )
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect((await getLinkByAlias('jump-1'))?.visitCount).toBe(1)
  })

  it('目标地址含非 ASCII 字符时也能正常跳转', async () => {
    await seed('jump-cn', 'https://例子.测试/游戏/下载?名=鲲')
    const response = await visit('jump-cn')
    expect(response.status).toBe(302)
    expect(response.headers.get('location')).toMatch(/^[\x20-\x7e]+$/)
  })

  it('别名不存在时回 404 纯文本', async () => {
    const response = await visit('nothere')
    expect(response.status).toBe(404)
    expect(response.headers.get('content-type')).toBe(
      'text/plain; charset=utf-8'
    )
    expect(response.headers.get('location')).toBeNull()
    expect(await response.text()).toBe('短链不存在')
  })

  it('短链停用后回 410, 重新启用后恢复跳转', async () => {
    const link = await seed('toggle-1', 'https://example.com/t')
    const edit = { destinationUrl: link.destinationUrl, description: '' }
    await updateLink(link.id, { ...edit, status: LINK_STATUS.DISABLED })
    const gone = await visit('toggle-1')
    expect(gone.status).toBe(410)
    expect(await gone.text()).toBe('短链已停用')
    await updateLink(link.id, { ...edit, status: LINK_STATUS.ACTIVE })
    expect((await visit('toggle-1')).status).toBe(302)
  })

  it('改了目标地址之后立即跳到新地址', async () => {
    const link = await seed('moved-1', 'https://example.com/old')
    await updateLink(link.id, {
      destinationUrl: 'https://example.com/new',
      description: '',
      status: LINK_STATUS.ACTIVE
    })
    expect((await visit('moved-1')).headers.get('location')).toBe(
      'https://example.com/new'
    )
  })
})
