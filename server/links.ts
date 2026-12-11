import { randomInt } from 'node:crypto'
import { Prisma } from '~/prisma/generated/client'
import {
  ALIAS_PATTERN,
  DESCRIPTION_MAX_LENGTH,
  DESTINATION_MAX_LENGTH,
  LINKS_PER_PAGE_DEFAULT,
  LINKS_PER_PAGE_MAX,
  LINK_STATUS
} from '~/constants/link'
import { prisma } from './db'
import type { short_link } from '~/prisma/generated/client'
import type { LinkErrorCode, LinkStatus } from '~/constants/link'

// 随机别名的字符集去掉了易混的 l / I / O / 0 / 1
const ALIAS_ALPHABET =
  'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
// 先试五次 6 位，再试五次 8 位：6 位空间拥挤之后 8 位基本不会再撞
const RANDOM_ALIAS_LENGTHS = [6, 6, 6, 6, 6, 8, 8, 8, 8, 8]

export interface ShortLink {
  id: number
  alias: string
  destinationUrl: string
  description: string
  status: LinkStatus
  visitCount: number
  lastVisitedAt: Date | null
  // 创建者的 TouchGal 用户 id；经 S2S 创建的为 0
  createdBy: number
  createdVia: string
  created: Date
}

const toShortLink = (row: short_link): ShortLink => ({
  id: row.id,
  alias: row.alias,
  destinationUrl: row.destination_url,
  description: row.description,
  status: row.status as LinkStatus,
  visitCount: Number(row.visit_count),
  lastVisitedAt: row.last_visited_at,
  createdBy: row.created_by,
  createdVia: row.created_via,
  created: row.created
})

// 列宽按字符（码点）计，与 PG 的 varchar(n) 同口径；String.length 数的是 UTF-16 码元
const charLength = (value: string) => [...value].length

// 目标地址落库前统一成 URL 的规范序列化（href）：结果只含 ASCII，可以直接写进 Location 头
// （头里出现非 ASCII 字符时 Response 会抛错）；同一个地址的不同写法也因此归并到一起，复用查得到。
// 只放行 http / https：javascript:、data: 之类的地址绝不能成为跳转目标
export const normalizeDestination = (raw: string): string | null => {
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > DESTINATION_MAX_LENGTH) {
    return null
  }
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return null
  }
  return url.href.length <= DESTINATION_MAX_LENGTH ? url.href : null
}

const randomAlias = (length: number) =>
  Array.from(
    { length },
    () => ALIAS_ALPHABET[randomInt(ALIAS_ALPHABET.length)]
  ).join('')

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002'

const isRecordNotFound = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2025'

export interface CreateLinkInput {
  destinationUrl: string
  // 留空 = 随机别名
  alias?: string
  description?: string
  // 仅对随机别名生效：已有指向同一目标的启用中短链时直接返回它，不再新建
  reuse?: boolean
  createdBy: number
  createdVia: string
}

export type CreateLinkResult =
  | { ok: true; link: ShortLink; reused: boolean }
  | {
      ok: false
      error: Extract<
        LinkErrorCode,
        | 'destination_invalid'
        | 'alias_invalid'
        | 'alias_taken'
        | 'description_too_long'
      >
    }

export const createLink = async (
  input: CreateLinkInput
): Promise<CreateLinkResult> => {
  const destinationUrl = normalizeDestination(input.destinationUrl)
  if (!destinationUrl) {
    return { ok: false, error: 'destination_invalid' }
  }
  const description = (input.description ?? '').trim()
  if (charLength(description) > DESCRIPTION_MAX_LENGTH) {
    return { ok: false, error: 'description_too_long' }
  }
  const data = {
    destination_url: destinationUrl,
    description,
    created_by: input.createdBy,
    created_via: input.createdVia
  }

  // 别名是否可用不先查后写：直接插入，由唯一约束裁决，并发的两次创建只会成功一个
  const alias = (input.alias ?? '').trim()
  if (alias) {
    if (!ALIAS_PATTERN.test(alias)) {
      return { ok: false, error: 'alias_invalid' }
    }
    try {
      const row = await prisma.short_link.create({ data: { ...data, alias } })
      return { ok: true, link: toShortLink(row), reused: false }
    } catch (error) {
      if (isUniqueViolation(error)) {
        return { ok: false, error: 'alias_taken' }
      }
      throw error
    }
  }

  if (input.reuse) {
    const existing = await prisma.short_link.findFirst({
      where: { destination_url: destinationUrl, status: LINK_STATUS.ACTIVE },
      orderBy: { id: 'asc' }
    })
    if (existing) {
      return { ok: true, link: toShortLink(existing), reused: true }
    }
  }

  for (const length of RANDOM_ALIAS_LENGTHS) {
    try {
      const row = await prisma.short_link.create({
        data: { ...data, alias: randomAlias(length) }
      })
      return { ok: true, link: toShortLink(row), reused: false }
    } catch (error) {
      if (!isUniqueViolation(error)) {
        throw error
      }
    }
  }
  throw new Error('随机别名连续冲突, 未能生成短链')
}

export interface ListLinksInput {
  // 对别名、目标地址、备注做不区分大小写的子串匹配
  query?: string
  status?: LinkStatus
  page?: number
  perPage?: number
}

export interface LinkPage {
  links: ShortLink[]
  // 符合筛选条件的总数（跨所有页）
  total: number
  page: number
  perPage: number
  // 至少为 1：空列表也是「第 1 页，共 1 页」
  totalPages: number
}

const isPositiveInt = (value: number | undefined): value is number =>
  Number.isInteger(value) && (value as number) >= 1

// Prisma 的 contains 不转义 LIKE 通配符：搜「100%」应当找这段文字，而不是匹配全部
const escapeLike = (value: string) => value.replace(/[\\%_]/g, '\\$&')

// 搜索、筛选、分页都在库里做：短链数量没有上界（S2S 一直在建），在浏览器里筛只筛得到手上那一页。
// 页码超出末页时返回空列表与真实的总数，不悄悄挪到别的页
export const listLinks = async (
  input: ListLinksInput = {}
): Promise<LinkPage> => {
  // 不是正整数的页码回到第 1 页、每页条数回到默认值；条数超过上限时收到上限
  const page = isPositiveInt(input.page) ? input.page : 1
  const perPage = isPositiveInt(input.perPage)
    ? Math.min(input.perPage, LINKS_PER_PAGE_MAX)
    : LINKS_PER_PAGE_DEFAULT
  const term = input.query?.trim()
  const contains = term
    ? { contains: escapeLike(term), mode: 'insensitive' as const }
    : undefined
  const where: Prisma.short_linkWhereInput = {
    ...(input.status === undefined ? {} : { status: input.status }),
    ...(contains
      ? {
          OR: [
            { alias: contains },
            { destination_url: contains },
            { description: contains }
          ]
        }
      : {})
  }

  const [total, rows] = await Promise.all([
    prisma.short_link.count({ where }),
    prisma.short_link.findMany({
      where,
      orderBy: { id: 'desc' },
      skip: (page - 1) * perPage,
      take: perPage
    })
  ])
  return {
    links: rows.map(toShortLink),
    total,
    page,
    perPage,
    totalPages: Math.max(1, Math.ceil(total / perPage))
  }
}

export const getLinkByAlias = async (
  alias: string
): Promise<ShortLink | null> => {
  const row = await prisma.short_link.findUnique({ where: { alias } })
  return row ? toShortLink(row) : null
}

// 编辑表单总是提交全部可编辑字段，所以这是整组更新、不是差量。别名不可改：它是已经发出去的地址
export interface UpdateLinkInput {
  destinationUrl: string
  description: string
  status: number
}

export type UpdateLinkResult =
  | { ok: true; link: ShortLink }
  | {
      ok: false
      error: Extract<
        LinkErrorCode,
        | 'destination_invalid'
        | 'description_too_long'
        | 'status_invalid'
        | 'not_found'
      >
    }

export const updateLink = async (
  id: number,
  input: UpdateLinkInput
): Promise<UpdateLinkResult> => {
  const destinationUrl = normalizeDestination(input.destinationUrl)
  if (!destinationUrl) {
    return { ok: false, error: 'destination_invalid' }
  }
  const description = input.description.trim()
  if (charLength(description) > DESCRIPTION_MAX_LENGTH) {
    return { ok: false, error: 'description_too_long' }
  }
  if (
    input.status !== LINK_STATUS.ACTIVE &&
    input.status !== LINK_STATUS.DISABLED
  ) {
    return { ok: false, error: 'status_invalid' }
  }
  try {
    const row = await prisma.short_link.update({
      where: { id },
      data: {
        destination_url: destinationUrl,
        description,
        status: input.status
      }
    })
    return { ok: true, link: toShortLink(row) }
  } catch (error) {
    if (isRecordNotFound(error)) {
      return { ok: false, error: 'not_found' }
    }
    throw error
  }
}

// 返回是否真的删掉了一行
export const deleteLink = async (id: number): Promise<boolean> => {
  const { count } = await prisma.short_link.deleteMany({ where: { id } })
  return count > 0
}

export type RedirectResolution =
  | { kind: 'redirect'; destinationUrl: string }
  // 短链存在但已停用
  | { kind: 'gone' }
  | { kind: 'not_found' }

// 跳转的热路径：一条语句同时完成「取目标地址」与「计数」，库里往返一次。
// 访问时间由应用给出，与 Prisma 写入的其它时间列（updated、last_used_at）用同一个时钟
export const resolveRedirect = async (
  alias: string
): Promise<RedirectResolution> => {
  if (!ALIAS_PATTERN.test(alias)) {
    return { kind: 'not_found' }
  }
  const rows = await prisma.$queryRaw<{ destination_url: string }[]>`
    UPDATE short_link
    SET visit_count = visit_count + 1, last_visited_at = ${new Date()}
    WHERE alias = ${alias} AND status = ${LINK_STATUS.ACTIVE}
    RETURNING destination_url
  `
  if (rows.length > 0) {
    return { kind: 'redirect', destinationUrl: rows[0].destination_url }
  }
  const exists = await prisma.short_link.findUnique({
    where: { alias },
    select: { id: true }
  })
  return { kind: exists ? 'gone' : 'not_found' }
}

// S2S 接口的出参（snake_case，字段形状沿用 nextmoe-link-shortener 的 LinkDTO）
export const toLinkJson = (link: ShortLink, publicBaseUrl: string) => ({
  id: link.id,
  alias: link.alias,
  short_url: buildShortUrl(link.alias, publicBaseUrl),
  destination_url: link.destinationUrl,
  description: link.description,
  status: link.status,
  visit_count: link.visitCount,
  last_visited_at: link.lastVisitedAt?.toISOString() ?? null,
  created_by: link.createdBy,
  created_via: link.createdVia,
  created_at: link.created.toISOString()
})

export const buildShortUrl = (alias: string, publicBaseUrl: string) =>
  `${publicBaseUrl}/s/${alias}`
