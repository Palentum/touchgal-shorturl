// 短链的取值规则与文案。本文件不导入任何服务端模块，服务端与客户端组件都可以引用。

export const LINK_STATUS = { ACTIVE: 0, DISABLED: 1 } as const
export type LinkStatus = (typeof LINK_STATUS)[keyof typeof LINK_STATUS]

export const LINK_STATUS_LABEL: Record<LinkStatus, string> = {
  0: '启用',
  1: '停用'
}

// 控制台创建的短链在 created_via 里记这个值；经 S2S 创建的记 API Key 的名称
export const DASHBOARD_SOURCE = 'dashboard'

export const ALIAS_PATTERN = /^[A-Za-z0-9_-]{4,32}$/
export const DESTINATION_MAX_LENGTH = 2048
export const DESCRIPTION_MAX_LENGTH = 500
export const LINKS_PER_PAGE_DEFAULT = 20
export const LINKS_PER_PAGE_MAX = 100

export type LinkErrorCode =
  | 'destination_invalid'
  | 'alias_invalid'
  | 'alias_taken'
  | 'description_too_long'
  | 'status_invalid'
  | 'not_found'

export const LINK_ERROR_MESSAGE: Record<LinkErrorCode, string> = {
  destination_invalid: `目标地址必须是 http(s) 开头的完整网址, 且不超过 ${DESTINATION_MAX_LENGTH} 个字符`,
  alias_invalid: '自定义别名只能由 4-32 位字母、数字、下划线或连字符组成',
  alias_taken: '这个别名已被占用',
  description_too_long: `备注不能超过 ${DESCRIPTION_MAX_LENGTH} 个字符`,
  status_invalid: '状态取值无效',
  not_found: '短链不存在'
}
