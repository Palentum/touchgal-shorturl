// 时间一律在服务端按北京时间格式化，客户端不重算，也就没有时区不同导致的水合不一致
const formatter = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
})

export const DateTime = ({ value }: { value: Date | null }) =>
  value ? (
    <time dateTime={value.toISOString()} className="tabular-nums">
      {formatter.format(value)}
    </time>
  ) : (
    <span className="text-muted">—</span>
  )
