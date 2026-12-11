import 'dotenv/config'
import { defineConfig } from 'prisma/config'

// Prisma 7 起 CLI 不再自动读 .env，连接串只在这里交给 migrate 命令。
// 不用 prisma/config 的 env()：它在变量缺失时直接抛错，会让没有 .env 的全新检出
// 连 postinstall 的 prisma generate 都跑不了（generate 并不需要连接库）。
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: {
    url: process.env.SHORTLINK_DATABASE_URL ?? ''
  }
})
