import { describe, expect, it } from 'vitest'
import { DESTINATION_MAX_LENGTH } from '~/constants/link'
import { buildShortUrl, normalizeDestination, toLinkJson } from '~/server/links'

describe('normalizeDestination', () => {
  it('放行 http 与 https 的完整地址', () => {
    expect(normalizeDestination('https://example.com/a?b=1#c')).toBe(
      'https://example.com/a?b=1#c'
    )
    expect(normalizeDestination('http://example.com/x')).toBe(
      'http://example.com/x'
    )
  })

  it('去掉首尾空白, 并归一成规范写法', () => {
    expect(normalizeDestination('  HTTPS://Example.COM  ')).toBe(
      'https://example.com/'
    )
  })

  it('结果只含 ASCII, 可以直接写进 Location 头', () => {
    const normalized = normalizeDestination('https://例子.测试/路径?q=值')
    expect(normalized).toMatch(/^[\x20-\x7e]+$/)
    expect(() => new Headers({ Location: normalized as string })).not.toThrow()
  })

  it.each([
    ['javascript: 地址', 'javascript:alert(1)'],
    ['data: 地址', 'data:text/html,<script>alert(1)</script>'],
    ['其它协议', 'ftp://example.com/file'],
    ['相对地址', '/just/a/path'],
    ['没有协议', 'example.com'],
    ['空串', '   ']
  ])('拒绝%s', (_label, value) => {
    expect(normalizeDestination(value)).toBeNull()
  })

  it('拒绝超过长度上限的地址', () => {
    const base = 'https://example.com/'
    const atLimit = base + 'a'.repeat(DESTINATION_MAX_LENGTH - base.length)
    expect(normalizeDestination(atLimit)).toBe(atLimit)
    expect(normalizeDestination(atLimit + 'a')).toBeNull()
  })

  it('归一之后才超长的地址同样拒绝', () => {
    // 每个汉字在 href 里占 9 个字符 (%XX%XX%XX)
    const raw = 'https://example.com/' + '汉'.repeat(300)
    expect(raw.length).toBeLessThan(DESTINATION_MAX_LENGTH)
    expect(normalizeDestination(raw)).toBeNull()
  })
})

describe('toLinkJson', () => {
  it('输出 S2S 约定的 snake_case 字段与完整短链地址', () => {
    const created = new Date('2026-12-01T08:00:00.000Z')
    const visited = new Date('2026-12-02T09:30:00.000Z')
    expect(
      toLinkJson(
        {
          id: 7,
          alias: 'aB3kZ9',
          destinationUrl: 'https://example.com/',
          description: '备注',
          status: 0,
          visitCount: 12,
          lastVisitedAt: visited,
          createdBy: 0,
          createdVia: 'touchgal',
          created
        },
        'https://s.example.com'
      )
    ).toEqual({
      id: 7,
      alias: 'aB3kZ9',
      short_url: 'https://s.example.com/s/aB3kZ9',
      destination_url: 'https://example.com/',
      description: '备注',
      status: 0,
      visit_count: 12,
      last_visited_at: '2026-12-02T09:30:00.000Z',
      created_by: 0,
      created_via: 'touchgal',
      created_at: '2026-12-01T08:00:00.000Z'
    })
  })

  it('从未被访问过的短链 last_visited_at 为 null', () => {
    const json = toLinkJson(
      {
        id: 1,
        alias: 'abcd',
        destinationUrl: 'https://example.com/',
        description: '',
        status: 0,
        visitCount: 0,
        lastVisitedAt: null,
        createdBy: 1,
        createdVia: 'dashboard',
        created: new Date(0)
      },
      'http://127.0.0.1:3100'
    )
    expect(json.last_visited_at).toBeNull()
    expect(buildShortUrl('abcd', 'http://127.0.0.1:3100')).toBe(json.short_url)
  })
})
