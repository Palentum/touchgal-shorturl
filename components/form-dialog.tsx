'use client'

import { startTransition, useActionState, useId, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { FormEvent, ReactNode } from 'react'

// 控制台各个 Server Action 的返回值：没有 error 即成功
export interface ActionState {
  error?: string
}

interface DialogFormProps {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>
  submitLabel: string
  pendingLabel: string
  danger: boolean
  onDone: () => void
  // 参数是错误信息元素的 id（没有错误时为 undefined），字段用它挂 aria-describedby
  children: (errorId: string | undefined) => ReactNode
}

const DialogForm = ({
  action,
  submitLabel,
  pendingLabel,
  danger,
  onDone,
  children
}: DialogFormProps) => {
  const errorId = useId()
  const [state, dispatch, pending] = useActionState(
    async (previous: ActionState, formData: FormData) => {
      const next = await action(previous, formData)
      if (!next.error) {
        onDone()
      }
      return next
    },
    {}
  )

  // 不用 <form action>：React 会在 action 结束后重置表单，服务端报错时用户填的内容就全丢了
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (pending) {
      return
    }
    const formData = new FormData(event.currentTarget)
    startTransition(() => dispatch(formData))
  }

  const describedBy = state.error ? errorId : undefined

  return (
    <form onSubmit={submit} className="mt-4 grid gap-4">
      {children(describedBy)}
      {state.error && (
        <p
          id={errorId}
          role="alert"
          className="rounded-md bg-danger-soft px-3 py-2 text-danger"
        >
          {state.error}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          className="btn"
          onClick={onDone}
          // 删除类确认框把初始焦点放在安全的「取消」上
          data-autofocus={danger ? '' : undefined}
        >
          取消
        </button>
        <button
          type="submit"
          className={danger ? 'btn btn-danger' : 'btn btn-primary'}
          aria-disabled={pending}
        >
          {pending ? pendingLabel : submitLabel}
        </button>
      </div>
    </form>
  )
}

interface FormDialogProps extends Omit<DialogFormProps, 'onDone' | 'danger'> {
  triggerLabel: string
  // 同一页有多个同名触发按钮（每行一个「编辑」）时用它区分，须以 triggerLabel 开头
  triggerAriaLabel?: string
  triggerClassName: string
  title: string
  danger?: boolean
}

// 带触发按钮的模态表单对话框。每次打开都给表单换一个 key：字段与上一次的报错一起回到初始状态
export const FormDialog = ({
  triggerLabel,
  triggerAriaLabel,
  triggerClassName,
  title,
  danger = false,
  ...formProps
}: FormDialogProps) => {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const [session, setSession] = useState(0)

  const open = () => {
    // 先同步渲染出新表单再 showModal，初始焦点才会落在新表单的元素上
    flushSync(() => setSession((value) => value + 1))
    const dialog = dialogRef.current
    dialog?.showModal()
    dialog?.querySelector<HTMLElement>('[data-autofocus]')?.focus()
  }

  const close = () => dialogRef.current?.close()

  return (
    <>
      <button
        type="button"
        className={triggerClassName}
        aria-label={triggerAriaLabel}
        onClick={open}
      >
        {triggerLabel}
      </button>
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        className="w-[min(32rem,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] rounded-lg border border-line bg-surface p-5 text-ink whitespace-normal shadow-xl sm:p-6"
      >
        <h1 id={titleId} className="text-base font-semibold">
          {title}
        </h1>
        <DialogForm
          key={session}
          danger={danger}
          onDone={close}
          {...formProps}
        />
      </dialog>
    </>
  )
}
