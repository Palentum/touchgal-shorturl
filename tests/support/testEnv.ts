// 测试用的环境基线。vitest 的两份配置与集成测试的全局准备都从这里取，保证各处说的是同一个库。

// compose.yaml 起的本地 Postgres；集成测试在同一个实例里自建 shortlink_test，不碰开发库 shortlink
export const TEST_DATABASE_ADMIN_URL =
  'postgres://shortlink:shortlink_dev_password@127.0.0.1:54329/postgres'
export const TEST_DATABASE_NAME = 'shortlink_test'
export const TEST_DATABASE_URL = `postgres://shortlink:shortlink_dev_password@127.0.0.1:54329/${TEST_DATABASE_NAME}`

export const TEST_PUBLIC_BASE_URL = 'http://shortlink.test'
export const TEST_OIDC_CLIENT_ID = 'touchgal_shortlink_test'
export const TEST_OIDC_CLIENT_SECRET = 'shortlink-test-secret'
// 名单里的管理员；测试里 uid 7 代表「能通过 OIDC 认证、但不是管理员」的普通用户
export const TEST_ADMIN_UID = 1
export const TEST_NON_ADMIN_UID = 7

export const TEST_ENV = {
  SHORTLINK_PUBLIC_BASE_URL: TEST_PUBLIC_BASE_URL,
  // 占位值：用到 OIDC 的用例在起好进程内 OP 之后用 vi.stubEnv 换成真实地址
  SHORTLINK_OIDC_ISSUER: 'http://127.0.0.1:9/oidc',
  SHORTLINK_OIDC_CLIENT_ID: TEST_OIDC_CLIENT_ID,
  SHORTLINK_OIDC_CLIENT_SECRET: TEST_OIDC_CLIENT_SECRET,
  SHORTLINK_ADMIN_UIDS: `${TEST_ADMIN_UID},42`
}
