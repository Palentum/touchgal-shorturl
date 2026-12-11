import { defineConfig, globalIgnores } from 'eslint/config'
import nextCoreWebVitals from 'eslint-config-next/core-web-vitals'
import nextTypescript from 'eslint-config-next/typescript'

export default defineConfig([
  // eslint 不读 .gitignore：本地参考仓库、工作区文档与生成物都要显式排除
  globalIgnores([
    '.next/',
    '.ref/',
    '.claude/',
    'docs/',
    'node_modules/',
    'prisma/generated/',
    'next-env.d.ts'
  ]),
  ...nextCoreWebVitals,
  ...nextTypescript
])
