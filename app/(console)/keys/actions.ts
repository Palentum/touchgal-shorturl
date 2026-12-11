'use server'

import { revalidatePath } from 'next/cache'
import * as z from 'zod'
import { API_KEY_ERROR_MESSAGE } from '~/constants/apiKey'
import { createApiKey, deleteApiKey, setApiKeyDisabled } from '~/server/apiKeys'
import { requireAdmin } from '~/server/auth'
import type { ActionState } from '~/components/form-dialog'

export interface CreateApiKeyState extends ActionState {
  // 新 Key 的明文，只在创建成功的这一次返回
  plaintext?: string
}

const INVALID_FORM: ActionState = {
  error: '提交的内容不完整, 请刷新页面后重试'
}

const apiKeyId = z.coerce.number().int().positive()

const createApiKeyForm = z.object({ name: z.string() })

const setApiKeyDisabledForm = z.object({
  id: apiKeyId,
  disabled: z.enum(['true', 'false'])
})

const deleteApiKeyForm = z.object({ id: apiKeyId })

// 每个 action 都先鉴权：Server Action 是可以被直接 POST 的公开入口，layout 里的检查保护不到它
export const createApiKeyAction = async (
  _previous: CreateApiKeyState,
  formData: FormData
): Promise<CreateApiKeyState> => {
  const admin = await requireAdmin()
  const form = createApiKeyForm.safeParse(Object.fromEntries(formData))
  if (!form.success) {
    return INVALID_FORM
  }
  const result = await createApiKey({
    name: form.data.name,
    createdBy: admin.uid
  })
  if (!result.ok) {
    return { error: API_KEY_ERROR_MESSAGE[result.error] }
  }
  revalidatePath('/keys')
  return { plaintext: result.plaintext }
}

// 停用 / 启用直接由服务端渲染的表单提交，不需要回传状态。
// 表单带的是目标状态而不是「切换」，重复提交结果不变；返回 false（行已不在）同样当作完成
export const setApiKeyDisabledAction = async (formData: FormData) => {
  await requireAdmin()
  const form = setApiKeyDisabledForm.safeParse(Object.fromEntries(formData))
  if (!form.success) {
    return
  }
  await setApiKeyDisabled(form.data.id, form.data.disabled === 'true')
  revalidatePath('/keys')
}

export const deleteApiKeyAction = async (
  _previous: ActionState,
  formData: FormData
): Promise<ActionState> => {
  await requireAdmin()
  const form = deleteApiKeyForm.safeParse(Object.fromEntries(formData))
  if (!form.success) {
    return INVALID_FORM
  }
  await deleteApiKey(form.data.id)
  revalidatePath('/keys')
  return {}
}
