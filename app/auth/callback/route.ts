import { NextResponse } from 'next/server'
import { OIDC_CALLBACK_PATH, getEnv } from '~/server/env'
import { LOGIN_TX_COOKIE, completeLogin, decodeLoginTx } from '~/server/oidc'
import {
  SESSION_COOKIE,
  createSession,
  sessionCookieOptions
} from '~/server/session'
import type { NextRequest } from 'next/server'

// OIDC 回调。跳转目标一律基于配置的对外源拼出，不用 request.url（反向代理后面它是内网地址）
export const GET = async (request: NextRequest) => {
  const env = getEnv()
  const finish = (path: string) => {
    const response = NextResponse.redirect(new URL(path, env.publicBaseUrl))
    // 登录事务只用一次，无论成败都清掉
    response.cookies.set(LOGIN_TX_COOKIE, '', {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.secureCookies,
      path: OIDC_CALLBACK_PATH,
      maxAge: 0
    })
    return response
  }

  const tx = decodeLoginTx(request.cookies.get(LOGIN_TX_COOKIE)?.value)
  if (!tx) {
    return finish('/?error=login_failed')
  }

  let outcome
  try {
    outcome = await completeLogin(request.nextUrl.searchParams, tx)
  } catch (error) {
    console.error('[auth] OIDC 回调处理失败', error)
    return finish('/?error=login_failed')
  }
  if (outcome.kind === 'forbidden') {
    console.warn(`[auth] 非管理员账号尝试登录控制台: uid=${outcome.uid}`)
    return finish('/?error=forbidden')
  }

  const token = await createSession(outcome.identity)
  const response = finish('/dash')
  response.cookies.set(
    SESSION_COOKIE,
    token,
    sessionCookieOptions(env.secureCookies)
  )
  return response
}
