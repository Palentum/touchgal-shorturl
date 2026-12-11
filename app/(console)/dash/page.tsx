import Form from 'next/form'
import Link from 'next/link'
import { CopyButton } from '~/components/copy-button'
import { DateTime } from '~/components/date-time'
import {
  CreateLinkDialog,
  DeleteLinkDialog,
  EditLinkDialog
} from '~/components/link-dialogs'
import {
  DASHBOARD_SOURCE,
  LINK_STATUS,
  LINK_STATUS_LABEL
} from '~/constants/link'
import { requireAdmin } from '~/server/auth'
import { getEnv } from '~/server/env'
import { buildShortUrl, listLinks } from '~/server/links'
import type { Metadata } from 'next'
import type { LinkStatus } from '~/constants/link'

export const metadata: Metadata = { title: '短链' }

type SearchParams = Record<string, string | string[] | undefined>

// 同名参数出现多次时（?q=a&q=b）不去猜用哪个，当作没给
const single = (value: string | string[] | undefined) =>
  typeof value === 'string' ? value : undefined

const parseStatus = (raw: string | undefined): LinkStatus | undefined =>
  raw === '0'
    ? LINK_STATUS.ACTIVE
    : raw === '1'
      ? LINK_STATUS.DISABLED
      : undefined

// 页码只认正整数，并限制位数：超大的值会一路变成数据库里的 OFFSET
const parsePage = (raw: string | undefined) =>
  raw && /^[1-9]\d{0,5}$/.test(raw) ? Number(raw) : 1

// 筛选与分页的状态都在 URL 里：刷新、分享链接、浏览器前进后退都能还原同一屏
const DashPage = async ({
  searchParams
}: {
  searchParams: Promise<SearchParams>
}) => {
  await requireAdmin()
  const params = await searchParams
  const query = single(params.q)?.trim() ?? ''
  const status = parseStatus(single(params.status))
  const { links, total, page, totalPages } = await listLinks({
    query,
    status,
    page: parsePage(single(params.page))
  })
  const { publicBaseUrl } = getEnv()
  const filtered = query !== '' || status !== undefined

  const pageHref = (target: number) => {
    const search = new URLSearchParams()
    if (query) {
      search.set('q', query)
    }
    if (status !== undefined) {
      search.set('status', String(status))
    }
    if (target > 1) {
      search.set('page', String(target))
    }
    const encoded = search.toString()
    return encoded ? `/dash?${encoded}` : '/dash'
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold">短链</h1>
        <CreateLinkDialog />
      </div>

      <search className="mt-4 block">
        {/* 筛选条件变了就重新挂载：输入框是非受控的，否则「清除筛选」后框里还留着旧关键词 */}
        <Form
          key={`${query}\n${status}`}
          action="/dash"
          className="flex flex-wrap gap-2"
        >
          <label htmlFor="link-query" className="sr-only">
            搜索短链
          </label>
          <input
            id="link-query"
            type="search"
            name="q"
            defaultValue={query}
            placeholder="搜索别名、目标地址或备注"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            className="input min-w-0 flex-1 basis-56"
          />
          <label htmlFor="link-status" className="sr-only">
            状态
          </label>
          <select
            id="link-status"
            name="status"
            defaultValue={status === undefined ? '' : String(status)}
            className="input w-auto"
          >
            <option value="">全部状态</option>
            <option value={LINK_STATUS.ACTIVE}>
              {LINK_STATUS_LABEL[LINK_STATUS.ACTIVE]}
            </option>
            <option value={LINK_STATUS.DISABLED}>
              {LINK_STATUS_LABEL[LINK_STATUS.DISABLED]}
            </option>
          </select>
          <button type="submit" className="btn">
            筛选
          </button>
          {filtered && (
            <Link href="/dash" className="btn btn-quiet">
              清除筛选
            </Link>
          )}
        </Form>
      </search>

      {links.length === 0 ? (
        <div className="mt-4 rounded-lg border border-dashed border-line-strong bg-surface px-6 py-12 text-center">
          {total > 0 ? (
            <>
              <p className="font-medium">这一页没有内容</p>
              <p className="mt-1 text-muted">
                共 {total} 条, 只有 {totalPages} 页
              </p>
              <Link href={pageHref(1)} className="btn mt-4">
                回到第 1 页
              </Link>
            </>
          ) : filtered ? (
            <>
              <p className="font-medium">没有符合条件的短链</p>
              <p className="mt-1 text-muted">换个关键词或状态再试试</p>
              <Link href="/dash" className="btn mt-4">
                清除筛选
              </Link>
            </>
          ) : (
            <>
              <p className="font-medium">还没有短链</p>
              <p className="mt-1 text-muted">
                点「新建短链」创建第一条; TouchGal 通过 API
                生成的短链也会列在这里
              </p>
            </>
          )}
        </div>
      ) : (
        <div
          role="region"
          aria-labelledby="links-caption"
          tabIndex={0}
          className="mt-4 overflow-x-auto rounded-lg border border-line bg-surface"
        >
          <table className="data-table">
            <caption id="links-caption" className="sr-only">
              短链列表
            </caption>
            <thead>
              <tr>
                <th scope="col">短链</th>
                <th scope="col">目标地址</th>
                <th scope="col">备注</th>
                <th scope="col">状态</th>
                <th scope="col" className="text-end">
                  访问次数
                </th>
                <th scope="col">最近访问</th>
                <th scope="col">来源</th>
                <th scope="col">创建时间</th>
                <th scope="col">操作</th>
              </tr>
            </thead>
            <tbody>
              {links.map((link) => {
                const shortUrl = buildShortUrl(link.alias, publicBaseUrl)
                return (
                  <tr key={link.id}>
                    <th scope="row">
                      <span className="inline-flex items-center gap-1">
                        <span className="font-mono text-[0.8125rem]">
                          <span className="text-muted">
                            {shortUrl.slice(0, -link.alias.length)}
                          </span>
                          <span className="font-semibold text-accent">
                            {link.alias}
                          </span>
                        </span>
                        <CopyButton
                          value={shortUrl}
                          label={`复制短链 ${link.alias}`}
                        />
                      </span>
                    </th>
                    <td>
                      <a
                        href={link.destinationUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={link.destinationUrl}
                        className="block max-w-[24rem] truncate hover:underline"
                      >
                        {link.destinationUrl}
                      </a>
                    </td>
                    <td>
                      {link.description ? (
                        <span
                          title={link.description}
                          className="block max-w-[14rem] truncate"
                        >
                          {link.description}
                        </span>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                    <td>
                      <span
                        className={
                          link.status === LINK_STATUS.ACTIVE
                            ? 'badge badge-active'
                            : 'badge'
                        }
                      >
                        {LINK_STATUS_LABEL[link.status]}
                      </span>
                    </td>
                    <td className="text-end tabular-nums">
                      {link.visitCount.toLocaleString('zh-CN')}
                    </td>
                    <td>
                      <DateTime value={link.lastVisitedAt} />
                    </td>
                    <td>
                      {link.createdVia === DASHBOARD_SOURCE
                        ? '控制台'
                        : link.createdVia}
                    </td>
                    <td>
                      <DateTime value={link.created} />
                    </td>
                    <td>
                      <div className="flex gap-1">
                        <EditLinkDialog
                          link={{
                            id: link.id,
                            alias: link.alias,
                            destinationUrl: link.destinationUrl,
                            description: link.description,
                            status: link.status
                          }}
                        />
                        <DeleteLinkDialog id={link.id} alias={link.alias} />
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {total > 0 && (
        <nav
          aria-label="分页"
          className="mt-4 flex flex-wrap items-center justify-between gap-3"
        >
          <p className="text-muted tabular-nums">
            第 {page} / {totalPages} 页 · 共 {total} 条
          </p>
          <div className="flex gap-2">
            {page > 1 && (
              <Link
                href={pageHref(Math.min(page - 1, totalPages))}
                className="btn"
              >
                上一页
              </Link>
            )}
            {page < totalPages && (
              <Link href={pageHref(page + 1)} className="btn">
                下一页
              </Link>
            )}
          </div>
        </nav>
      )}
    </>
  )
}

export default DashPage
