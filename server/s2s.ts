import { NextResponse } from 'next/server'
import { verifyApiKey } from './apiKeys'
import type { ApiKey } from './apiKeys'

// S2S 接口的错误应答一律是 { message }，配合状态码使用
export const s2sError = (message: string, status: number) =>
  NextResponse.json({ message }, { status })

// 校验 Bearer API Key。通过返回 key，否则返回可以直接回给调用方的 401
export const authenticateS2S = async (
  request: Request
): Promise<ApiKey | NextResponse> => {
  const key = await verifyApiKey(request.headers.get('authorization'))
  return (
    key ??
    NextResponse.json(
      { message: 'API Key 缺失、无效或已停用' },
      { status: 401, headers: { 'WWW-Authenticate': 'Bearer' } }
    )
  )
}
