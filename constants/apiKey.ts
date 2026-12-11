// API Key 的取值规则与文案。本文件不导入任何服务端模块，服务端与客户端组件都可以引用。

export const API_KEY_PREFIX = 'slk_'
export const API_KEY_NAME_MAX_LENGTH = 100

export type ApiKeyErrorCode = 'name_invalid' | 'name_reserved' | 'name_taken'

export const API_KEY_ERROR_MESSAGE: Record<ApiKeyErrorCode, string> = {
  name_invalid: `名称不能为空, 且不超过 ${API_KEY_NAME_MAX_LENGTH} 个字符`,
  name_reserved: '这个名称是保留词, 请换一个',
  name_taken: '已有同名的 API Key'
}
