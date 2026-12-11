import { prisma } from '~/server/db'

// 每条集成用例开始前调用：清空全部业务表并让自增主键从 1 重新开始
export const resetDb = async () => {
  await prisma.$executeRawUnsafe(
    'TRUNCATE short_link, api_key, admin_session RESTART IDENTITY'
  )
}
