import { beforeEach, describe, expect, it } from 'vitest'
import { DASHBOARD_SOURCE, LINK_STATUS } from '~/constants/link'
import { prisma } from '~/server/db'
import {
  createLink,
  deleteLink,
  getLinkByAlias,
  listLinks,
  resolveRedirect,
  updateLink
} from '~/server/links'
import { resetDb } from '~/tests/support/db'

beforeEach(resetDb)

const fromDashboard = { createdBy: 1, createdVia: DASHBOARD_SOURCE }

// 断言创建成功并取出短链，失败时把错误码带进报错信息
const mustCreate = async (input: Parameters<typeof createLink>[0]) => {
  const result = await createLink(input)
  if (!result.ok) {
    throw new Error(`创建短链失败: ${result.error}`)
  }
  return result
}

describe('createLink', () => {
  it('不给别名时生成 6 位、不含易混字符的随机别名', async () => {
    const { link, reused } = await mustCreate({
      destinationUrl: 'https://example.com/a',
      ...fromDashboard
    })
    expect(link.alias).toMatch(/^[a-km-zA-HJ-NP-Z2-9]{6}$/)
    expect(reused).toBe(false)
    expect(link).toMatchObject({
      destinationUrl: 'https://example.com/a',
      description: '',
      status: LINK_STATUS.ACTIVE,
      visitCount: 0,
      lastVisitedAt: null,
      createdBy: 1,
      createdVia: DASHBOARD_SOURCE
    })
  })

  it('落库的目标地址是归一后的写法', async () => {
    const { link } = await mustCreate({
      destinationUrl: '  HTTPS://Example.com  ',
      ...fromDashboard
    })
    expect(link.destinationUrl).toBe('https://example.com/')
  })

  it('接受自定义别名, 备注去掉首尾空白', async () => {
    const { link } = await mustCreate({
      destinationUrl: 'https://example.com/a',
      alias: 'my-link_1',
      description: '  活动页  ',
      ...fromDashboard
    })
    expect(link.alias).toBe('my-link_1')
    expect(link.description).toBe('活动页')
  })

  it('自定义别名已存在时回 alias_taken, 不覆盖原有短链', async () => {
    await mustCreate({
      destinationUrl: 'https://example.com/first',
      alias: 'taken',
      ...fromDashboard
    })
    expect(
      await createLink({
        destinationUrl: 'https://example.com/second',
        alias: 'taken',
        ...fromDashboard
      })
    ).toEqual({ ok: false, error: 'alias_taken' })
    expect((await getLinkByAlias('taken'))?.destinationUrl).toBe(
      'https://example.com/first'
    )
  })

  it('并发抢同一个别名只成功一个', async () => {
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        createLink({
          destinationUrl: `https://example.com/${index}`,
          alias: 'race',
          ...fromDashboard
        })
      )
    )
    expect(results.filter((result) => result.ok)).toHaveLength(1)
    expect(
      results.filter((result) => !result.ok && result.error === 'alias_taken')
    ).toHaveLength(7)
  })

  it.each([
    ['太短', 'abc'],
    ['太长', 'a'.repeat(33)],
    ['含非法字符', 'has space'],
    ['含斜杠', 'a/b/c'],
    ['含中文', '短链接啊']
  ])('拒绝%s的自定义别名', async (_label, alias) => {
    expect(
      await createLink({
        destinationUrl: 'https://example.com/',
        alias,
        ...fromDashboard
      })
    ).toEqual({ ok: false, error: 'alias_invalid' })
  })

  it('拒绝非 http(s) 的目标地址', async () => {
    expect(
      await createLink({
        destinationUrl: 'javascript:alert(1)',
        ...fromDashboard
      })
    ).toEqual({ ok: false, error: 'destination_invalid' })
    expect(await prisma.short_link.count()).toBe(0)
  })

  it('备注按字符数计: 500 个字符 (含代理对) 可以, 501 个不行', async () => {
    const { link } = await mustCreate({
      destinationUrl: 'https://example.com/',
      description: '😀'.repeat(500),
      ...fromDashboard
    })
    expect([...link.description]).toHaveLength(500)
    expect(
      await createLink({
        destinationUrl: 'https://example.com/',
        description: 'a'.repeat(501),
        ...fromDashboard
      })
    ).toEqual({ ok: false, error: 'description_too_long' })
  })

  describe('reuse', () => {
    const viaKey = { createdBy: 0, createdVia: 'touchgal', reuse: true }

    it('同一个目标地址再次创建时返回已有的那一条', async () => {
      const first = await mustCreate({
        destinationUrl: 'https://example.com/res/1',
        ...viaKey
      })
      const second = await mustCreate({
        destinationUrl: 'https://example.com/res/1',
        ...viaKey
      })
      expect(first.reused).toBe(false)
      expect(second.reused).toBe(true)
      expect(second.link.id).toBe(first.link.id)
      expect(await prisma.short_link.count()).toBe(1)
    })

    it('写法不同但归一后相同的地址也算同一个目标', async () => {
      const first = await mustCreate({
        destinationUrl: 'https://example.com',
        ...viaKey
      })
      const second = await mustCreate({
        destinationUrl: 'HTTPS://EXAMPLE.COM/',
        ...viaKey
      })
      expect(second.reused).toBe(true)
      expect(second.link.id).toBe(first.link.id)
    })

    it('已停用的短链不参与复用', async () => {
      const first = await mustCreate({
        destinationUrl: 'https://example.com/res/2',
        ...viaKey
      })
      await updateLink(first.link.id, {
        destinationUrl: first.link.destinationUrl,
        description: '',
        status: LINK_STATUS.DISABLED
      })
      const second = await mustCreate({
        destinationUrl: 'https://example.com/res/2',
        ...viaKey
      })
      expect(second.reused).toBe(false)
      expect(second.link.id).not.toBe(first.link.id)
    })

    it('多条都指向同一目标时复用最早的那条', async () => {
      const first = await mustCreate({
        destinationUrl: 'https://example.com/res/3',
        ...viaKey,
        reuse: false
      })
      await mustCreate({
        destinationUrl: 'https://example.com/res/3',
        ...viaKey,
        reuse: false
      })
      const third = await mustCreate({
        destinationUrl: 'https://example.com/res/3',
        ...viaKey
      })
      expect(third.reused).toBe(true)
      expect(third.link.id).toBe(first.link.id)
    })

    it('reuse 为 false 时总是新建', async () => {
      const first = await mustCreate({
        destinationUrl: 'https://example.com/res/4',
        ...viaKey
      })
      const second = await mustCreate({
        destinationUrl: 'https://example.com/res/4',
        ...viaKey,
        reuse: false
      })
      expect(second.reused).toBe(false)
      expect(second.link.id).not.toBe(first.link.id)
    })

    it('指定了别名时不复用', async () => {
      await mustCreate({
        destinationUrl: 'https://example.com/res/5',
        ...viaKey
      })
      const second = await mustCreate({
        destinationUrl: 'https://example.com/res/5',
        alias: 'custom5',
        ...viaKey
      })
      expect(second.reused).toBe(false)
      expect(second.link.alias).toBe('custom5')
    })
  })
})

describe('listLinks', () => {
  const seed = async (count: number) => {
    for (let index = 1; index <= count; index++) {
      await mustCreate({
        destinationUrl: `https://example.com/item/${index}`,
        alias: `item-${String(index).padStart(3, '0')}`,
        ...fromDashboard
      })
    }
  }

  it('空库是第 1 页、共 1 页', async () => {
    expect(await listLinks()).toEqual({
      links: [],
      total: 0,
      page: 1,
      perPage: 20,
      totalPages: 1
    })
  })

  it('翻完所有页, 每一行恰好出现一次, 新的在前', async () => {
    await seed(45)
    const seen: string[] = []
    for (let page = 1; page <= 3; page++) {
      const result = await listLinks({ page, perPage: 20 })
      expect(result.total).toBe(45)
      expect(result.totalPages).toBe(3)
      seen.push(...result.links.map((link) => link.alias))
    }
    expect(seen).toHaveLength(45)
    expect(new Set(seen).size).toBe(45)
    expect(seen[0]).toBe('item-045')
    expect(seen[44]).toBe('item-001')
  })

  it('页码超出末页时返回空列表与真实总数', async () => {
    await seed(3)
    const result = await listLinks({ page: 9, perPage: 2 })
    expect(result.links).toEqual([])
    expect(result).toMatchObject({ total: 3, page: 9, totalPages: 2 })
  })

  it('页码与每页条数越界时收回到合法范围', async () => {
    await seed(3)
    expect(await listLinks({ page: 0, perPage: 0 })).toMatchObject({
      page: 1,
      perPage: 20
    })
    expect(await listLinks({ page: -5, perPage: 5000 })).toMatchObject({
      page: 1,
      perPage: 100
    })
    expect(await listLinks({ page: Number.NaN, perPage: 2.5 })).toMatchObject({
      page: 1,
      perPage: 20
    })
  })

  it('搜索覆盖别名、目标地址与备注, 不区分大小写, 且搜的是全库而不是当前页', async () => {
    await seed(30)
    await mustCreate({
      destinationUrl: 'https://example.com/Special-Target',
      alias: 'needle-a',
      ...fromDashboard
    })
    await mustCreate({
      destinationUrl: 'https://example.com/plain',
      alias: 'plain-1',
      description: '含有 NEEDLE 的备注',
      ...fromDashboard
    })
    const byAlias = await listLinks({ query: 'NEEDLE' })
    expect(byAlias.links.map((link) => link.alias).sort()).toEqual([
      'needle-a',
      'plain-1'
    ])
    const byDestination = await listLinks({ query: 'special-target' })
    expect(byDestination.links.map((link) => link.alias)).toEqual(['needle-a'])
    // 第 2 页上的行也搜得到
    expect((await listLinks({ query: 'item-001' })).total).toBe(1)
  })

  it('搜索词里的 % 与 _ 按字面匹配', async () => {
    await mustCreate({
      destinationUrl: 'https://example.com/a',
      alias: 'sale-a',
      description: '满 100% 返现',
      ...fromDashboard
    })
    await mustCreate({
      destinationUrl: 'https://example.com/b',
      alias: 'sale-b',
      description: '满 100 元返现',
      ...fromDashboard
    })
    await mustCreate({
      destinationUrl: 'https://example.com/c',
      alias: 'under_score',
      ...fromDashboard
    })
    expect(
      (await listLinks({ query: '100%' })).links.map((link) => link.alias)
    ).toEqual(['sale-a'])
    expect(
      (await listLinks({ query: 'r_s' })).links.map((link) => link.alias)
    ).toEqual(['under_score'])
    expect((await listLinks({ query: '%' })).total).toBe(1)
    expect((await listLinks({ query: '\\' })).total).toBe(0)
  })

  it('状态筛选与搜索是「且」的关系', async () => {
    const kept = await mustCreate({
      destinationUrl: 'https://example.com/match-on',
      alias: 'match-on',
      ...fromDashboard
    })
    const off = await mustCreate({
      destinationUrl: 'https://example.com/match-off',
      alias: 'match-off',
      ...fromDashboard
    })
    await mustCreate({
      destinationUrl: 'https://example.com/other',
      alias: 'other-on',
      ...fromDashboard
    })
    await updateLink(off.link.id, {
      destinationUrl: off.link.destinationUrl,
      description: '',
      status: LINK_STATUS.DISABLED
    })
    const active = await listLinks({
      query: 'match',
      status: LINK_STATUS.ACTIVE
    })
    expect(active.links.map((link) => link.id)).toEqual([kept.link.id])
    const disabled = await listLinks({ status: LINK_STATUS.DISABLED })
    expect(disabled.links.map((link) => link.id)).toEqual([off.link.id])
  })
})

describe('updateLink', () => {
  it('整组更新可编辑字段, 别名与来源不变', async () => {
    const { link } = await mustCreate({
      destinationUrl: 'https://example.com/old',
      alias: 'edit-me',
      description: '旧备注',
      ...fromDashboard
    })
    const result = await updateLink(link.id, {
      destinationUrl: 'https://example.com/new',
      description: ' 新备注 ',
      status: LINK_STATUS.DISABLED
    })
    expect(result).toMatchObject({
      ok: true,
      link: {
        id: link.id,
        alias: 'edit-me',
        destinationUrl: 'https://example.com/new',
        description: '新备注',
        status: LINK_STATUS.DISABLED,
        createdVia: DASHBOARD_SOURCE
      }
    })
  })

  it('目标不存在时回 not_found', async () => {
    expect(
      await updateLink(999, {
        destinationUrl: 'https://example.com/',
        description: '',
        status: LINK_STATUS.ACTIVE
      })
    ).toEqual({ ok: false, error: 'not_found' })
  })

  it('校验不过时不改库', async () => {
    const { link } = await mustCreate({
      destinationUrl: 'https://example.com/keep',
      alias: 'keep-me',
      ...fromDashboard
    })
    expect(
      await updateLink(link.id, {
        destinationUrl: 'ftp://example.com/',
        description: '',
        status: LINK_STATUS.ACTIVE
      })
    ).toEqual({ ok: false, error: 'destination_invalid' })
    expect(
      await updateLink(link.id, {
        destinationUrl: 'https://example.com/',
        description: 'a'.repeat(501),
        status: LINK_STATUS.ACTIVE
      })
    ).toEqual({ ok: false, error: 'description_too_long' })
    expect(
      await updateLink(link.id, {
        destinationUrl: 'https://example.com/',
        description: '',
        status: 2
      })
    ).toEqual({ ok: false, error: 'status_invalid' })
    expect((await getLinkByAlias('keep-me'))?.destinationUrl).toBe(
      'https://example.com/keep'
    )
  })
})

describe('deleteLink', () => {
  it('删掉存在的短链返回 true, 再删返回 false', async () => {
    const { link } = await mustCreate({
      destinationUrl: 'https://example.com/',
      alias: 'bye-bye',
      ...fromDashboard
    })
    expect(await deleteLink(link.id)).toBe(true)
    expect(await getLinkByAlias('bye-bye')).toBeNull()
    expect(await deleteLink(link.id)).toBe(false)
  })
})

describe('resolveRedirect', () => {
  it('返回目标地址, 计数加一并记下访问时间', async () => {
    const { link } = await mustCreate({
      destinationUrl: 'https://example.com/go',
      alias: 'go-now',
      ...fromDashboard
    })
    const rowBefore = await prisma.short_link.findUniqueOrThrow({
      where: { id: link.id }
    })
    // 创建时间是「刚才」: 库的会话时区不是 UTC 时也不漂移
    expect(Math.abs(rowBefore.created.getTime() - Date.now())).toBeLessThan(
      60_000
    )

    const before = Date.now()
    expect(await resolveRedirect('go-now')).toEqual({
      kind: 'redirect',
      destinationUrl: 'https://example.com/go'
    })
    const after = await getLinkByAlias('go-now')
    expect(after?.visitCount).toBe(1)
    const visitedAt = after?.lastVisitedAt?.getTime() ?? 0
    expect(visitedAt).toBeGreaterThanOrEqual(before)
    expect(visitedAt).toBeLessThanOrEqual(Date.now())
    // 计数不算「编辑」: updated 不动
    const rowAfter = await prisma.short_link.findUniqueOrThrow({
      where: { id: link.id }
    })
    expect(rowAfter.updated.getTime()).toBe(rowBefore.updated.getTime())
  })

  it('并发访问不丢计数', async () => {
    await mustCreate({
      destinationUrl: 'https://example.com/hot',
      alias: 'hot-link',
      ...fromDashboard
    })
    await Promise.all(
      Array.from({ length: 40 }, () => resolveRedirect('hot-link'))
    )
    expect((await getLinkByAlias('hot-link'))?.visitCount).toBe(40)
  })

  it('已停用的短链回 gone, 且不计数', async () => {
    const { link } = await mustCreate({
      destinationUrl: 'https://example.com/off',
      alias: 'off-link',
      ...fromDashboard
    })
    await updateLink(link.id, {
      destinationUrl: link.destinationUrl,
      description: '',
      status: LINK_STATUS.DISABLED
    })
    expect(await resolveRedirect('off-link')).toEqual({ kind: 'gone' })
    const after = await getLinkByAlias('off-link')
    expect(after?.visitCount).toBe(0)
    expect(after?.lastVisitedAt).toBeNull()
  })

  it('不存在的别名与格式不合法的别名都回 not_found', async () => {
    expect(await resolveRedirect('nothere')).toEqual({ kind: 'not_found' })
    expect(await resolveRedirect('a')).toEqual({ kind: 'not_found' })
    expect(await resolveRedirect("x' OR '1'='1")).toEqual({
      kind: 'not_found'
    })
  })

  it('别名区分大小写', async () => {
    await mustCreate({
      destinationUrl: 'https://example.com/case',
      alias: 'CaseAlias',
      ...fromDashboard
    })
    expect(await resolveRedirect('casealias')).toEqual({ kind: 'not_found' })
    expect((await resolveRedirect('CaseAlias')).kind).toBe('redirect')
  })
})
