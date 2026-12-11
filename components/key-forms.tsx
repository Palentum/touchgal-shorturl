'use client'

import {
  startTransition,
  useActionState,
  useEffect,
  useId,
  useRef,
  useState
} from 'react'
import {
  createApiKeyAction,
  deleteApiKeyAction
} from '~/app/(console)/keys/actions'
import { API_KEY_NAME_MAX_LENGTH } from '~/constants/apiKey'
import { CopyButton } from './copy-button'
import { FormDialog } from './form-dialog'
import type { FormEvent } from 'react'
import type { CreateApiKeyState } from '~/app/(console)/keys/actions'

export const CreateKeyForm = () => {
  const fieldId = useId()
  const formRef = useRef<HTMLFormElement>(null)
  const panelRef = useRef<HTMLHeadingElement>(null)
  // 明文只活在这个组件的内存里：收起面板、刷新或离开页面后就再也拿不到了
  const [plaintext, setPlaintext] = useState<string | null>(null)
  const [state, dispatch, pending] = useActionState(
    async (previous: CreateApiKeyState, formData: FormData) => {
      const next = await createApiKeyAction(previous, formData)
      if (next.plaintext) {
        formRef.current?.reset()
        setPlaintext(next.plaintext)
      }
      return next
    },
    {}
  )

  // 面板出现时把焦点移过去，读屏用户也能马上听到「只显示这一次」
  useEffect(() => {
    if (plaintext) {
      panelRef.current?.focus()
    }
  }, [plaintext])

  // 不用 <form action>：React 会在 action 结束后重置表单，服务端报错时输入的名称会丢
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (pending) {
      return
    }
    const formData = new FormData(event.currentTarget)
    startTransition(() => dispatch(formData))
  }

  const errorId = `${fieldId}-error`

  return (
    <>
      <form ref={formRef} onSubmit={submit} className="grid gap-1.5">
        <label htmlFor={`${fieldId}-name`} className="font-medium">
          名称
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            id={`${fieldId}-name`}
            name="name"
            required
            maxLength={API_KEY_NAME_MAX_LENGTH}
            autoComplete="off"
            spellCheck={false}
            className="input min-w-0 flex-1 basis-48"
            aria-describedby={
              state.error ? `${fieldId}-hint ${errorId}` : `${fieldId}-hint`
            }
          />
          <button
            type="submit"
            className="btn btn-primary"
            aria-disabled={pending}
          >
            {pending ? '创建中…' : '创建 Key'}
          </button>
        </div>
        <p id={`${fieldId}-hint`} className="text-xs text-muted">
          用来区分调用方, 例如 touchgal-next; 它会作为「来源」记在经这个 Key
          创建的短链上
        </p>
        {state.error && (
          <p
            id={errorId}
            role="alert"
            className="rounded-md bg-danger-soft px-3 py-2 text-danger"
          >
            {state.error}
          </p>
        )}
      </form>

      {plaintext && (
        <section
          aria-labelledby={`${fieldId}-created`}
          className="mt-4 rounded-md border border-caution-line bg-caution-soft p-4"
        >
          <h3
            id={`${fieldId}-created`}
            ref={panelRef}
            tabIndex={-1}
            className="font-semibold"
          >
            新的 API Key 已创建
          </h3>
          <p className="mt-1 text-caution">
            它只显示这一次, 收起、刷新或离开页面后都无法再查看;
            请现在复制并妥善保存
          </p>
          <div className="mt-3 flex items-start gap-2 rounded-md border border-line bg-surface px-3 py-2">
            <code className="min-w-0 flex-1 font-mono text-[0.8125rem] break-all select-all">
              {plaintext}
            </code>
            <CopyButton value={plaintext} label="复制新的 API Key" />
          </div>
          <button
            type="button"
            className="btn mt-3"
            onClick={() => setPlaintext(null)}
          >
            我已保存, 收起
          </button>
        </section>
      )}
    </>
  )
}

export const DeleteKeyDialog = ({ id, name }: { id: number; name: string }) => (
  <FormDialog
    triggerLabel="删除"
    triggerAriaLabel={`删除 ${name}`}
    triggerClassName="btn btn-quiet btn-quiet-danger"
    title="删除 API Key"
    submitLabel="删除 Key"
    pendingLabel="删除中…"
    danger
    action={deleteApiKeyAction}
  >
    {() => (
      <>
        <input type="hidden" name="id" value={id} />
        <p>
          确定删除 API Key <strong className="font-semibold">{name}</strong> 吗?
          用它调用短链接口的服务会立即失败, 删除后无法恢复
        </p>
        <p className="text-muted">
          已经创建的短链不受影响; 只想暂时禁用的话, 可以改为停用
        </p>
      </>
    )}
  </FormDialog>
)
