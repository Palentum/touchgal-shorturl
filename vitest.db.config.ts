import { fileURLToPath } from 'node:url'
import { configDefaults, defineConfig } from 'vitest/config'
import { TEST_DATABASE_URL, TEST_ENV } from './tests/support/testEnv.ts'

// 集成测试：连 compose.yaml 起的 Postgres（先 pnpm db:up）。全局准备会重建 shortlink_test 并执行迁移
export default defineConfig({
  resolve: {
    alias: { '~': fileURLToPath(new URL('./', import.meta.url)) }
  },
  test: {
    include: ['**/__tests__/**/*.db.test.ts'],
    exclude: [...configDefaults.exclude, '.next/**', '.ref/**', 'docs/**'],
    globalSetup: ['./tests/support/dbSetup.ts'],
    // 所有用例共用一个库、每条用例开始前清表，文件之间不能并行
    fileParallelism: false,
    env: { ...TEST_ENV, SHORTLINK_DATABASE_URL: TEST_DATABASE_URL }
  }
})
