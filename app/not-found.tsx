import Link from 'next/link'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: '页面不存在' }

const NotFound = () => (
  <main className="grid min-h-dvh place-items-center p-4">
    <div className="text-center">
      <p className="font-mono text-sm text-muted">404</p>
      <h1 className="mt-2 text-lg font-semibold">页面不存在</h1>
      <Link href="/" className="btn mt-5">
        返回首页
      </Link>
    </div>
  </main>
)

export default NotFound
