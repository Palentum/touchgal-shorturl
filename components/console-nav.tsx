'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const NAV_ITEMS = [
  { href: '/dash', label: '短链' },
  { href: '/keys', label: 'API Keys' }
]

// layout 拿不到当前路径，标记当前页只能在客户端做
export const ConsoleNav = () => {
  const pathname = usePathname()
  return (
    <nav aria-label="控制台">
      <ul className="flex gap-1">
        {NAV_ITEMS.map(({ href, label }) => (
          <li key={href}>
            <Link
              href={href}
              aria-current={pathname === href ? 'page' : undefined}
              className="inline-flex min-h-9 items-center rounded-md px-3 font-medium text-muted hover:text-ink aria-[current=page]:bg-accent-soft aria-[current=page]:text-accent"
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
