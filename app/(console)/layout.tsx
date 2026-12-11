import { ConsoleNav } from '~/components/console-nav'
import { SubmitButton } from '~/components/submit-button'
import { requireAdmin } from '~/server/auth'
import { logout } from './actions'
import type { ReactNode } from 'react'

const ConsoleLayout = async ({ children }: { children: ReactNode }) => {
  const admin = await requireAdmin()
  return (
    <>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2.5">
          <span className="flex items-center gap-2 font-semibold">
            <span
              aria-hidden="true"
              className="rounded bg-accent-soft px-1.5 py-0.5 font-mono text-xs font-semibold text-accent"
            >
              /s/
            </span>
            TouchGal 短链
          </span>
          <div className="order-last w-full sm:order-none sm:w-auto">
            <ConsoleNav />
          </div>
          <div className="ms-auto flex items-center gap-3">
            <span className="flex min-w-0 items-center gap-2">
              {admin.avatar ? (
                // 头像来自 TouchGal 的任意域名，next/image 需要逐个配置远程域名，这里用不上它的优化
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={admin.avatar}
                  alt=""
                  width={28}
                  height={28}
                  className="size-7 shrink-0 rounded-full bg-sunken object-cover"
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="grid size-7 shrink-0 place-items-center rounded-full bg-accent-soft text-xs font-semibold text-accent"
                >
                  {Array.from(admin.name)[0]}
                </span>
              )}
              {/* 窄屏只留头像，名字仍给读屏 */}
              <span className="max-w-[10em] truncate max-sm:sr-only">
                {admin.name}
              </span>
            </span>
            <form action={logout}>
              <SubmitButton className="btn" pendingLabel="退出中…">
                退出登录
              </SubmitButton>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6">{children}</main>
    </>
  )
}

export default ConsoleLayout
