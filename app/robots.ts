import type { MetadataRoute } from 'next'

// 整站不许抓取：控制台没有公开内容，爬虫顺着短链走还会虚增访问计数
const robots = (): MetadataRoute.Robots => ({
  rules: { userAgent: '*', disallow: '/' }
})

export default robots
