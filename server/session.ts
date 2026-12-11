import { createHash, randomBytes } from 'node:crypto'
import { prisma } from './db'
import { getEnv } from './env'

export const SESSION_COOKIE = 'shortlink_session'
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60

export interface AdminIdentity {
  // TouchGal 用户 id（OIDC 的 sub）
  uid: number
  name: string
  avatar: string
}

// 库里只存令牌的摘要：拿到库的人也还原不出能用的 cookie
const hashToken = (token: string) =>
  createHash('sha256').update(token).digest('hex')

export const sessionCookieOptions = (secure: boolean) => ({
  httpOnly: true,
  sameSite: 'lax' as const,
  secure,
  path: '/',
  maxAge: SESSION_TTL_SECONDS
})

// 建立会话，返回写进 cookie 的随机令牌。顺手清掉已过期的行：登录本来就不频繁，不值得另起定时任务
export const createSession = async (admin: AdminIdentity) => {
  const token = randomBytes(32).toString('base64url')
  const now = Date.now()
  await prisma.admin_session.deleteMany({
    where: { expires_at: { lt: new Date(now) } }
  })
  await prisma.admin_session.create({
    data: {
      id: hashToken(token),
      uid: admin.uid,
      name: admin.name,
      avatar: admin.avatar,
      expires_at: new Date(now + SESSION_TTL_SECONDS * 1000)
    }
  })
  return token
}

// 白名单在每次解析时复核：把某个 uid 从 SHORTLINK_ADMIN_UIDS 里拿掉并重启之后，
// 他手里还没过期的会话立刻失效，不必等它自然到期
export const resolveSession = async (
  token: string | undefined
): Promise<AdminIdentity | null> => {
  if (!token) {
    return null
  }
  const row = await prisma.admin_session.findUnique({
    where: { id: hashToken(token) }
  })
  if (!row || row.expires_at.getTime() <= Date.now()) {
    return null
  }
  if (!getEnv().adminUids.has(row.uid)) {
    return null
  }
  return { uid: row.uid, name: row.name, avatar: row.avatar }
}

export const destroySession = async (token: string | undefined) => {
  if (token) {
    await prisma.admin_session.deleteMany({ where: { id: hashToken(token) } })
  }
}
