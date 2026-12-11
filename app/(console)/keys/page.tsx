import { DateTime } from '~/components/date-time'
import { CreateKeyForm, DeleteKeyDialog } from '~/components/key-forms'
import { SubmitButton } from '~/components/submit-button'
import { listApiKeys } from '~/server/apiKeys'
import { requireAdmin } from '~/server/auth'
import { getEnv } from '~/server/env'
import { setApiKeyDisabledAction } from './actions'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'API Keys' }

const KeysPage = async () => {
  await requireAdmin()
  const keys = await listApiKeys()
  const { publicBaseUrl } = getEnv()
  const usage = [
    `POST ${publicBaseUrl}/api/s2s/links`,
    'Authorization: Bearer slk_...',
    'Content-Type: application/json',
    '',
    '{ "destination_url": "https://..." }'
  ].join('\n')

  return (
    <>
      <h1 className="text-lg font-semibold">API Keys</h1>
      <p className="mt-1 text-muted">
        TouchGal 的服务端凭 API Key 调用短链接口; 每个调用方各用一个 Key,
        出问题时可以单独停用
      </p>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <section
          aria-labelledby="create-key-title"
          className="rounded-lg border border-line bg-surface p-4 sm:p-5"
        >
          <h2 id="create-key-title" className="font-semibold">
            新建 API Key
          </h2>
          <div className="mt-3">
            <CreateKeyForm />
          </div>
        </section>
        <section
          aria-labelledby="usage-title"
          className="min-w-0 rounded-lg border border-line bg-surface p-4 sm:p-5"
        >
          <h2 id="usage-title" className="font-semibold">
            调用方式
          </h2>
          <p className="mt-1 text-muted">
            TouchGal 创建短链时发出的请求; 同一目标地址重复提交,
            拿到的是同一条短链
          </p>
          <pre
            tabIndex={0}
            className="mt-3 overflow-x-auto rounded-md bg-sunken p-3 font-mono text-[0.8125rem] leading-relaxed"
          >
            <code>{usage}</code>
          </pre>
        </section>
      </div>

      {keys.length === 0 ? (
        <div className="mt-6 rounded-lg border border-dashed border-line-strong bg-surface px-6 py-12 text-center">
          <p className="font-medium">还没有 API Key</p>
          <p className="mt-1 text-muted">
            在上方创建一个, 配置到 TouchGal 的服务端即可调用
          </p>
        </div>
      ) : (
        <div
          role="region"
          aria-labelledby="keys-caption"
          tabIndex={0}
          className="mt-6 overflow-x-auto rounded-lg border border-line bg-surface"
        >
          <table className="data-table">
            <caption id="keys-caption" className="sr-only">
              API Key 列表
            </caption>
            <thead>
              <tr>
                <th scope="col">名称</th>
                <th scope="col">Key 前缀</th>
                <th scope="col">状态</th>
                <th scope="col">最近使用</th>
                <th scope="col">创建时间</th>
                <th scope="col">操作</th>
              </tr>
            </thead>
            <tbody>
              {keys.map((key) => {
                const toggleLabel = key.disabled ? '启用' : '停用'
                return (
                  <tr key={key.id}>
                    <th scope="row" className="font-medium">
                      {key.name}
                    </th>
                    <td>
                      <code className="font-mono text-[0.8125rem] text-muted">
                        {`${key.keyPrefix}…`}
                      </code>
                    </td>
                    <td>
                      <span
                        className={
                          key.disabled ? 'badge' : 'badge badge-active'
                        }
                      >
                        {key.disabled ? '已停用' : '启用'}
                      </span>
                    </td>
                    <td>
                      <DateTime value={key.lastUsedAt} />
                    </td>
                    <td>
                      <DateTime value={key.created} />
                    </td>
                    <td>
                      <div className="flex gap-1">
                        {/* 表单带的是目标状态，不是「切换」：页面过期时重复点击也不会来回翻转 */}
                        <form action={setApiKeyDisabledAction}>
                          <input type="hidden" name="id" value={key.id} />
                          <input
                            type="hidden"
                            name="disabled"
                            value={key.disabled ? 'false' : 'true'}
                          />
                          <SubmitButton
                            className="btn btn-quiet"
                            pendingLabel={`${toggleLabel}中…`}
                            ariaLabel={`${toggleLabel} ${key.name}`}
                          >
                            {toggleLabel}
                          </SubmitButton>
                        </form>
                        <DeleteKeyDialog id={key.id} name={key.name} />
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

export default KeysPage
