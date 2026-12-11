import { NextResponse } from 'next/server'
import * as z from 'zod'
import { LINK_ERROR_MESSAGE } from '~/constants/link'
import { getEnv } from '~/server/env'
import { createLink, toLinkJson } from '~/server/links'
import { authenticateS2S, s2sError } from '~/server/s2s'

// 严格对象：不认识的字段直接拒绝。参考实现里的 expires_at / max_visits / forward_params
// 本服务不支持，悄悄忽略会让调用方以为它们生效了
const createLinkBody = z.strictObject({
  destination_url: z.string(),
  // 留空 = 随机别名
  alias: z.string().optional(),
  description: z.string().optional(),
  // 默认 true：重复提交同一个目标地址返回同一条短链
  reuse: z.boolean().optional()
})

// 创建（或复用）短链，供 kun-touchgal-next 以 Bearer API Key 调用
export const POST = async (request: Request) => {
  const key = await authenticateS2S(request)
  if (key instanceof NextResponse) {
    return key
  }

  let payload: unknown
  try {
    payload = await request.json()
  } catch {
    return s2sError('请求体必须是 JSON', 400)
  }
  const body = createLinkBody.safeParse(payload)
  if (!body.success) {
    return s2sError(`请求体不合法: ${z.prettifyError(body.error)}`, 422)
  }

  const result = await createLink({
    destinationUrl: body.data.destination_url,
    alias: body.data.alias,
    description: body.data.description,
    reuse: body.data.reuse ?? true,
    createdBy: 0,
    createdVia: key.name
  })
  if (!result.ok) {
    return s2sError(
      LINK_ERROR_MESSAGE[result.error],
      result.error === 'alias_taken' ? 409 : 422
    )
  }
  return NextResponse.json({
    ...toLinkJson(result.link, getEnv().publicBaseUrl),
    reused: result.reused
  })
}
