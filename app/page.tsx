import { redirect } from 'next/navigation'
import { getAdmin } from '~/server/auth'

// OIDC 回调失败时带回来的 ?error=；用 Map 而不是对象字面量，?error=toString 之类的值才不会命中原型属性
const LOGIN_ERROR_MESSAGE = new Map([
  ['forbidden', '该账号不在短链管理员名单内'],
  ['login_failed', '登录失败, 请重试'],
  ['login_unavailable', '暂时无法连接 TouchGal 登录服务, 请稍后重试']
])

const HomePage = async ({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) => {
  if (await getAdmin()) {
    redirect('/dash')
  }
  const { error } = await searchParams
  const notice =
    typeof error === 'string' ? LOGIN_ERROR_MESSAGE.get(error) : undefined

  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <div className="w-full max-w-sm rounded-lg border border-line bg-surface p-6 sm:p-8">
        <span
          aria-hidden="true"
          className="inline-flex rounded-md bg-accent-soft px-2 py-1 font-mono text-sm font-semibold text-accent"
        >
          /s/
        </span>
        <h1 className="mt-4 text-xl font-semibold">TouchGal 短链</h1>
        <p className="mt-1 text-muted">
          管理 TouchGal 的短链接与调用凭据, 仅限管理员使用
        </p>
        {notice && (
          <p
            role="alert"
            className="mt-5 rounded-md border border-danger bg-danger-soft px-3 py-2 text-danger"
          >
            {notice}
          </p>
        )}
        {/* 必须是普通链接：next/link 会预取这个地址，每次预取都会凭空发起一次登录事务 */}
        <a href="/api/auth/login" className="btn btn-primary mt-6 w-full">
          使用 TouchGal 账号登录
        </a>
      </div>
    </main>
  )
}

export default HomePage
