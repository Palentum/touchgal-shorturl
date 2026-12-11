import './globals.css'
import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'

export const metadata: Metadata = {
  title: { default: 'TouchGal 短链', template: '%s · TouchGal 短链' },
  robots: { index: false, follow: false }
}

// 让浏览器在样式加载前就知道页面支持深浅两种配色，避免深色模式下先闪一下白底
export const viewport: Viewport = {
  colorScheme: 'light dark'
}

const RootLayout = ({ children }: { children: ReactNode }) => (
  <html lang="zh-CN">
    <body className="min-h-dvh antialiased">{children}</body>
  </html>
)

export default RootLayout
