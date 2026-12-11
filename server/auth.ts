import { cache } from 'react'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { SESSION_COOKIE, resolveSession } from './session'

// 当前请求的管理员身份；同一次渲染里多处调用只查一次库
export const getAdmin = cache(async () =>
  resolveSession((await cookies()).get(SESSION_COOKIE)?.value)
)

// 控制台的每个页面与每个 Server Action 都要先调它：layout 里的检查在客户端导航时不会重跑，
// 而 Server Action 是可以被直接 POST 的公开入口，鉴权必须紧贴着数据访问
export const requireAdmin = async () => {
  const admin = await getAdmin()
  if (!admin) {
    redirect('/')
  }
  return admin
}
