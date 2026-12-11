'use client'

import { useFormStatus } from 'react-dom'
import type { ReactNode } from 'react'

// 给服务端渲染的 <form action={serverAction}> 用的提交按钮：提交中换文案，并忽略重复点击
export const SubmitButton = ({
  className,
  pendingLabel,
  ariaLabel,
  children
}: {
  className: string
  pendingLabel: string
  ariaLabel?: string
  children: ReactNode
}) => {
  const { pending } = useFormStatus()
  return (
    <button
      type="submit"
      className={className}
      aria-label={ariaLabel}
      aria-disabled={pending}
      onClick={(event) => {
        if (pending) {
          event.preventDefault()
        }
      }}
    >
      {pending ? pendingLabel : children}
    </button>
  )
}
