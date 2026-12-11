import { beforeEach, describe, expect, it } from 'vitest'
import { GET } from '~/app/api/s2s/links/[alias]/route'
import { POST } from '~/app/api/s2s/links/route'
import { createApiKey, setApiKeyDisabled } from '~/server/apiKeys'
import { prisma } from '~/server/db'
import { resetDb } from '~/tests/support/db'
import { TEST_PUBLIC_BASE_URL } from '~/tests/support/testEnv'

const ENDPOINT = `${TEST_PUBLIC_BASE_URL}/api/s2s/links`

let apiKey: string
let apiKeyId: number

beforeEach(async () => {
  await resetDb()
  const created = await createApiKey({ name: 'touchgal', createdBy: 1 })
  if (!created.ok) {
    throw new Error('准备 API Key 失败')
  }
  apiKey = created.plaintext
  apiKeyId = created.key.id
})

const create = (
  body: unknown,
  authorization: string | null = `Bearer ${apiKey}`
) =>
  POST(
    new Request(ENDPOINT, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(authorization === null ? {} : { authorization })
      },
      body: typeof body === 'string' ? body : JSON.stringify(body)
    })
  )

const lookup = (
  alias: string,
  authorization: string | null = `Bearer ${apiKey}`
) =>
  GET(
    new Request(`${ENDPOINT}/${alias}`, {
      headers: authorization === null ? {} : { authorization }
    }),
    { params: Promise.resolve({ alias }) }
  )

describe('POST /api/s2s/links', () => {
  it('创建短链, 返回约定的字段与完整短链地址', async () => {
    const response = await create({
      destination_url: 'https://example.com/res/1',
      description: 'touchgal share'
    })
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body).toEqual({
      id: 1,
      alias: expect.stringMatching(/^[a-km-zA-HJ-NP-Z2-9]{6}$/),
      short_url: `${TEST_PUBLIC_BASE_URL}/s/${body.alias}`,
      destination_url: 'https://example.com/res/1',
      description: 'touchgal share',
      status: 0,
      visit_count: 0,
      last_visited_at: null,
      created_by: 0,
      created_via: 'touchgal',
      created_at: expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/),
      reused: false
    })
  })

  it('默认复用: 同一个目标地址第二次调用返回同一条短链', async () => {
    const first = await (
      await create({ destination_url: 'https://example.com/res/2' })
    ).json()
    const second = await (
      await create({ destination_url: 'https://example.com/res/2' })
    ).json()
    expect(second.reused).toBe(true)
    expect(second.alias).toBe(first.alias)
    expect(await prisma.short_link.count()).toBe(1)
  })

  it('reuse 为 false 时强制新建', async () => {
    const first = await (
      await create({ destination_url: 'https://example.com/res/3' })
    ).json()
    const second = await (
      await create({
        destination_url: 'https://example.com/res/3',
        reuse: false
      })
    ).json()
    expect(second.reused).toBe(false)
    expect(second.alias).not.toBe(first.alias)
  })

  it('自定义别名: 首次成功, 重复时回 409', async () => {
    const first = await create({
      destination_url: 'https://example.com/a',
      alias: 'custom-1'
    })
    expect((await first.json()).alias).toBe('custom-1')
    const second = await create({
      destination_url: 'https://example.com/b',
      alias: 'custom-1'
    })
    expect(second.status).toBe(409)
    expect(await second.json()).toEqual({ message: '这个别名已被占用' })
  })

  it.each([
    ['目标地址不是 http(s)', { destination_url: 'javascript:alert(1)' }],
    ['缺少目标地址', { description: 'x' }],
    ['目标地址类型不对', { destination_url: 42 }],
    ['别名不合法', { destination_url: 'https://example.com/', alias: 'a b' }],
    [
      '带了不支持的字段',
      { destination_url: 'https://example.com/', expires_at: '2027-01-01' }
    ],
    ['请求体不是对象', ['https://example.com/']]
  ])('%s时回 422 且不建短链', async (_label, body) => {
    const response = await create(body)
    expect(response.status).toBe(422)
    expect(typeof (await response.json()).message).toBe('string')
    expect(await prisma.short_link.count()).toBe(0)
  })

  it('请求体不是 JSON 时回 400', async () => {
    const response = await create('{not json')
    expect(response.status).toBe(400)
  })

  it.each([
    ['没带 Authorization', null],
    ['key 不存在', `Bearer slk_${'0'.repeat(64)}`],
    ['不是 Bearer', 'Basic abc']
  ])('%s时回 401 且不建短链', async (_label, authorization) => {
    const response = await create(
      { destination_url: 'https://example.com/' },
      authorization
    )
    expect(response.status).toBe(401)
    expect(response.headers.get('www-authenticate')).toBe('Bearer')
    expect(await prisma.short_link.count()).toBe(0)
  })

  it('key 被停用后回 401', async () => {
    await setApiKeyDisabled(apiKeyId, true)
    const response = await create({ destination_url: 'https://example.com/' })
    expect(response.status).toBe(401)
  })

  it('鉴权先于请求体解析: 没有 key 时不透露请求体哪里不对', async () => {
    const response = await create('{not json', null)
    expect(response.status).toBe(401)
  })
})

describe('GET /api/s2s/links/[alias]', () => {
  it('按别名查到短链', async () => {
    const created = await (
      await create({
        destination_url: 'https://example.com/res/9',
        alias: 'lookup-9'
      })
    ).json()
    const response = await lookup('lookup-9')
    expect(response.status).toBe(200)
    // 查询接口的出参与创建时相同, 只是没有 reused
    const link = { ...created }
    delete link.reused
    expect(await response.json()).toEqual(link)
  })

  it('别名不存在时回 404', async () => {
    const response = await lookup('nothere')
    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ message: '短链不存在' })
  })

  it('没有有效的 key 时回 401, 不透露别名是否存在', async () => {
    await create({ destination_url: 'https://example.com/', alias: 'secret-1' })
    expect((await lookup('secret-1', null)).status).toBe(401)
    expect((await lookup('nothere', null)).status).toBe(401)
  })
})
