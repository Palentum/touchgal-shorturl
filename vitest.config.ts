import { fileURLToPath } from 'node:url'
import { configDefaults, defineConfig } from 'vitest/config'
import { TEST_ENV } from './tests/support/testEnv.ts'

// 单元测试：不需要数据库。连真库的用例是 *.db.test.ts，由 vitest.db.config.ts（pnpm test:db）运行
export default defineConfig({
  resolve: {
    alias: { '~': fileURLToPath(new URL('./', import.meta.url)) }
  },
  test: {
    include: ['**/__tests__/**/*.test.ts'],
    // 显式 exclude 会整体覆盖默认值（含 node_modules），所以要把 configDefaults 展开
    exclude: [
      ...configDefaults.exclude,
      '.next/**',
      '.ref/**',
      'docs/**',
      '**/*.db.test.ts'
    ],
    env: {
      ...TEST_ENV,
      // 指向一个不存在的库：单元测试里误连数据库时立刻失败，而不是写进开发库
      SHORTLINK_DATABASE_URL: 'postgres://127.0.0.1:9/shortlink_unit'
    }
  }
})
