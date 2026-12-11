import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '~/prisma/generated/client'

// 每个进程只建一份 client（连同它背后的连接池）。挂在 globalThis 上：dev 的热更新与
// Next 按层重复求值模块时，模块顶层的变量是每次求值一份，直接写在顶层会建出多个互不相通的池。
// 这里不校验连接串：构建期收集路由信息也会加载本模块，那时没有环境变量；
// 连接是惰性的，配置是否齐全由 instrumentation.ts 在进程启动时把关。
const store = globalThis as typeof globalThis & {
  __shortlinkPrisma?: PrismaClient
}

export const prisma = (store.__shortlinkPrisma ??= new PrismaClient({
  adapter: new PrismaPg({
    connectionString: process.env.SHORTLINK_DATABASE_URL
  })
}))
