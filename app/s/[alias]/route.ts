import { resolveRedirect } from '~/server/links'

const text = (body: string, status: number) =>
  new Response(body, {
    status,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  })

// 短链跳转。302 且不许缓存：每次访问都要回到这里计数，停用与改目标也才能立刻生效
export const GET = async (
  _request: Request,
  { params }: { params: Promise<{ alias: string }> }
) => {
  const { alias } = await params
  const resolution = await resolveRedirect(alias)
  if (resolution.kind === 'redirect') {
    return new Response(null, {
      status: 302,
      headers: {
        Location: resolution.destinationUrl,
        'Cache-Control': 'no-store'
      }
    })
  }
  return resolution.kind === 'gone'
    ? text('短链已停用', 410)
    : text('短链不存在', 404)
}
