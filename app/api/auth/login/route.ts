import { NextResponse } from 'next/server'
import { OIDC_CALLBACK_PATH, getEnv } from '~/server/env'
import {
  LOGIN_TX_COOKIE,
  LOGIN_TX_TTL_SECONDS,
  beginLogin,
  encodeLoginTx
} from '~/server/oidc'

// 发起登录：生成 state / nonce / PKCE，把它们放进只发往回调地址的 httpOnly cookie，
// 然后把浏览器送去 TouchGal 的授权端点
export const GET = async () => {
  const env = getEnv()
  try {
    const { url, tx } = await beginLogin()
    const response = NextResponse.redirect(url)
    response.cookies.set(LOGIN_TX_COOKIE, encodeLoginTx(tx), {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.secureCookies,
      path: OIDC_CALLBACK_PATH,
      maxAge: LOGIN_TX_TTL_SECONDS
    })
    return response
  } catch (error) {
    // 走到这里基本是 discovery 失败：TouchGal 不可达，或 issuer 配置与它自报的不一致
    console.error('[auth] 发起 OIDC 登录失败', error)
    return NextResponse.redirect(
      new URL('/?error=login_unavailable', env.publicBaseUrl)
    )
  }
}
