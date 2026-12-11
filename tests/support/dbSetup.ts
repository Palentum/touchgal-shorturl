import { execFileSync } from 'node:child_process'
import pg from 'pg'
import {
  TEST_DATABASE_ADMIN_URL,
  TEST_DATABASE_NAME,
  TEST_DATABASE_URL
} from './testEnv'

// 集成测试的全局准备：重建测试库，再用与部署相同的命令（prisma migrate deploy）建表，
// 迁移文件本身因此也在被测范围内
const setup = async () => {
  const admin = new pg.Client({ connectionString: TEST_DATABASE_ADMIN_URL })
  try {
    await admin.connect()
  } catch (cause) {
    throw new Error(
      '连不上测试用的 Postgres (127.0.0.1:54329), 请先运行 pnpm db:up',
      { cause }
    )
  }
  try {
    await admin.query(
      `DROP DATABASE IF EXISTS ${TEST_DATABASE_NAME} WITH (FORCE)`
    )
    await admin.query(`CREATE DATABASE ${TEST_DATABASE_NAME}`)
    // 故意把会话时区设成非 UTC：时间列的读写若依赖会话时区，用例里的时刻比较就会差出 8 小时
    await admin.query(
      `ALTER DATABASE ${TEST_DATABASE_NAME} SET timezone TO 'Asia/Shanghai'`
    )
  } finally {
    await admin.end()
  }
  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    env: { ...process.env, SHORTLINK_DATABASE_URL: TEST_DATABASE_URL },
    stdio: 'pipe'
  })
}

export default setup
