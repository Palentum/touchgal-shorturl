import { createHash, randomBytes } from 'node:crypto'
import { Prisma } from '~/prisma/generated/client'
import { API_KEY_NAME_MAX_LENGTH, API_KEY_PREFIX } from '~/constants/apiKey'
import { DASHBOARD_SOURCE } from '~/constants/link'
import { prisma } from './db'
import type { api_key } from '~/prisma/generated/client'
import type { ApiKeyErrorCode } from '~/constants/apiKey'

// 明文 = 前缀 + 32 字节随机数的十六进制
const KEY_RANDOM_BYTES = 32
// 留着展示用的明文开头长度（"slk_ab12cd34"）
const KEY_PREFIX_DISPLAY = 12
// last_used_at 的写入间隔：S2S 调用可能很密，不必每次都写一行
const LAST_USED_WRITE_INTERVAL_MS = 60_000

// 认证方案名按 RFC 9110 不区分大小写；key 本身只有小写十六进制一种写法
const BEARER_PATTERN = new RegExp(
  `^[Bb][Ee][Aa][Rr][Ee][Rr] +(${API_KEY_PREFIX}[0-9a-f]{${KEY_RANDOM_BYTES * 2}})$`
)

export interface ApiKey {
  id: number
  name: string
  keyPrefix: string
  disabled: boolean
  lastUsedAt: Date | null
  createdBy: number
  created: Date
}

const toApiKey = (row: api_key): ApiKey => ({
  id: row.id,
  name: row.name,
  keyPrefix: row.key_prefix,
  disabled: row.disabled,
  lastUsedAt: row.last_used_at,
  createdBy: row.created_by,
  created: row.created
})

const hashKey = (plaintext: string) =>
  createHash('sha256').update(plaintext).digest('hex')

export type CreateApiKeyResult =
  // plaintext 只在这里出现一次，之后再也取不回来
  | { ok: true; key: ApiKey; plaintext: string }
  | { ok: false; error: ApiKeyErrorCode }

export const createApiKey = async (input: {
  name: string
  createdBy: number
}): Promise<CreateApiKeyResult> => {
  const name = input.name.trim()
  if (!name || [...name].length > API_KEY_NAME_MAX_LENGTH) {
    return { ok: false, error: 'name_invalid' }
  }
  // 名称会写进短链的 created_via，不能与控制台的来源标记撞名
  if (name === DASHBOARD_SOURCE) {
    return { ok: false, error: 'name_reserved' }
  }
  const plaintext =
    API_KEY_PREFIX + randomBytes(KEY_RANDOM_BYTES).toString('hex')
  try {
    const row = await prisma.api_key.create({
      data: {
        name,
        key_hash: hashKey(plaintext),
        key_prefix: plaintext.slice(0, KEY_PREFIX_DISPLAY),
        created_by: input.createdBy
      }
    })
    return { ok: true, key: toApiKey(row), plaintext }
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      return { ok: false, error: 'name_taken' }
    }
    throw error
  }
}

export const listApiKeys = async (): Promise<ApiKey[]> => {
  const rows = await prisma.api_key.findMany({ orderBy: { id: 'asc' } })
  return rows.map(toApiKey)
}

// 停用是可撤销的吊销；返回是否命中了一行
export const setApiKeyDisabled = async (
  id: number,
  disabled: boolean
): Promise<boolean> => {
  const { count } = await prisma.api_key.updateMany({
    where: { id },
    data: { disabled }
  })
  return count > 0
}

export const deleteApiKey = async (id: number): Promise<boolean> => {
  const { count } = await prisma.api_key.deleteMany({ where: { id } })
  return count > 0
}

// 校验 S2S 请求的 Authorization 头。缺失、格式不对、查无此 key、已停用一律返回 null，
// 调用方统一回 401、不区分原因（不泄露某个 key 是否存在）
export const verifyApiKey = async (
  authorization: string | null
): Promise<ApiKey | null> => {
  const match = BEARER_PATTERN.exec(authorization ?? '')
  if (!match) {
    return null
  }
  const row = await prisma.api_key.findUnique({
    where: { key_hash: hashKey(match[1]) }
  })
  if (!row || row.disabled) {
    return null
  }
  const now = new Date()
  await prisma.api_key.updateMany({
    where: {
      id: row.id,
      OR: [
        { last_used_at: null },
        {
          last_used_at: {
            lt: new Date(now.getTime() - LAST_USED_WRITE_INTERVAL_MS)
          }
        }
      ]
    },
    data: { last_used_at: now }
  })
  return toApiKey(row)
}
