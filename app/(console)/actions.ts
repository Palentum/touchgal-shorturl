'use server'

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { requireAdmin } from '~/server/auth'
import { SESSION_COOKIE, destroySession } from '~/server/session'

// 退出登录：删掉库里的会话行与浏览器里的 cookie，回到登录页
export const logout = async () => {
  await requireAdmin()
  const cookieStore = await cookies()
  await destroySession(cookieStore.get(SESSION_COOKIE)?.value)
  cookieStore.delete(SESSION_COOKIE)
  redirect('/')
}
