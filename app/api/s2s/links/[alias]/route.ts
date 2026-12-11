import { NextResponse } from 'next/server'
import { LINK_ERROR_MESSAGE } from '~/constants/link'
import { getEnv } from '~/server/env'
import { getLinkByAlias, toLinkJson } from '~/server/links'
import { authenticateS2S, s2sError } from '~/server/s2s'

// 按别名查询单条短链
export const GET = async (
  request: Request,
  { params }: { params: Promise<{ alias: string }> }
) => {
  const key = await authenticateS2S(request)
  if (key instanceof NextResponse) {
    return key
  }
  const { alias } = await params
  const link = await getLinkByAlias(alias)
  if (!link) {
    return s2sError(LINK_ERROR_MESSAGE.not_found, 404)
  }
  return NextResponse.json(toLinkJson(link, getEnv().publicBaseUrl))
}
