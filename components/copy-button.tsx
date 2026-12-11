'use client'

import { useEffect, useRef, useState } from 'react'

const FEEDBACK_MS = 2000

const FEEDBACK_TEXT = { copied: '已复制', failed: '复制失败' } as const

// 只有图标的复制按钮。label 是可访问名称，要写明复制的是什么（表格里每行一个，光写「复制」分不清）
export const CopyButton = ({
  value,
  label
}: {
  value: string
  label: string
}) => {
  const [result, setResult] = useState<keyof typeof FEEDBACK_TEXT | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => () => clearTimeout(timer.current), [])

  const copy = async () => {
    clearTimeout(timer.current)
    try {
      await navigator.clipboard.writeText(value)
      setResult('copied')
    } catch {
      // 非 https 页面没有 navigator.clipboard，用户也可能拒绝授权：失败同样要显示出来
      setResult('failed')
    }
    timer.current = setTimeout(() => setResult(null), FEEDBACK_MS)
  }

  return (
    <span className="relative inline-flex align-middle">
      <button
        type="button"
        onClick={copy}
        aria-label={label}
        className="inline-flex min-h-7 min-w-7 items-center justify-center rounded-md text-muted hover:bg-sunken hover:text-ink"
      >
        {result === 'copied' ? (
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            className="size-4 text-accent"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M3.5 8.5l3 3 6-7" />
          </svg>
        ) : (
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            className="size-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          >
            <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
            <path d="M10.5 3.5v-.5A1.5 1.5 0 0 0 9 1.5H4A1.5 1.5 0 0 0 2.5 3v5A1.5 1.5 0 0 0 4 9.5h.5" />
          </svg>
        )}
      </button>
      {/* 提示气泡本身就是 live region；放在按钮外面，按钮的子元素对读屏是表现性的，放里面不一定会播报 */}
      <span
        role="status"
        className={`pointer-events-none absolute top-1/2 right-full z-10 me-1 -translate-y-1/2 rounded bg-ink px-1.5 py-0.5 text-xs whitespace-nowrap text-surface transition-opacity ${result ? 'opacity-100' : 'opacity-0'}`}
      >
        {result ? FEEDBACK_TEXT[result] : ''}
      </span>
    </span>
  )
}
