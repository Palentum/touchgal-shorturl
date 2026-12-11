'use server'

import { revalidatePath } from 'next/cache'
import * as z from 'zod'
import { DASHBOARD_SOURCE, LINK_ERROR_MESSAGE } from '~/constants/link'
import { requireAdmin } from '~/server/auth'
import { createLink, deleteLink, updateLink } from '~/server/links'
import type { ActionState } from '~/components/form-dialog'

// 表单里本该有的字段缺了或类型不对，只会是页面过期或请求被改过
const INVALID_FORM: ActionState = {
  error: '提交的内容不完整, 请刷新页面后重试'
}

const linkId = z.coerce.number().int().positive()

const createLinkForm = z.object({
  destinationUrl: z.string(),
  alias: z.string(),
  description: z.string()
})

const updateLinkForm = z.object({
  id: linkId,
  destinationUrl: z.string(),
  description: z.string(),
  status: z.coerce.number().int()
})

const deleteLinkForm = z.object({ id: linkId })

// 每个 action 都先鉴权：Server Action 是可以被直接 POST 的公开入口，layout 里的检查保护不到它
export const createLinkAction = async (
  _previous: ActionState,
  formData: FormData
): Promise<ActionState> => {
  const admin = await requireAdmin()
  const form = createLinkForm.safeParse(Object.fromEntries(formData))
  if (!form.success) {
    return INVALID_FORM
  }
  const result = await createLink({
    ...form.data,
    reuse: false,
    createdBy: admin.uid,
    createdVia: DASHBOARD_SOURCE
  })
  if (!result.ok) {
    return { error: LINK_ERROR_MESSAGE[result.error] }
  }
  revalidatePath('/dash')
  return {}
}

export const updateLinkAction = async (
  _previous: ActionState,
  formData: FormData
): Promise<ActionState> => {
  await requireAdmin()
  const form = updateLinkForm.safeParse(Object.fromEntries(formData))
  if (!form.success) {
    return INVALID_FORM
  }
  const { id, ...input } = form.data
  const result = await updateLink(id, input)
  if (!result.ok) {
    return { error: LINK_ERROR_MESSAGE[result.error] }
  }
  revalidatePath('/dash')
  return {}
}

// 删除返回 false 说明这一行已经不在了，结果与删除成功相同
export const deleteLinkAction = async (
  _previous: ActionState,
  formData: FormData
): Promise<ActionState> => {
  await requireAdmin()
  const form = deleteLinkForm.safeParse(Object.fromEntries(formData))
  if (!form.success) {
    return INVALID_FORM
  }
  await deleteLink(form.data.id)
  revalidatePath('/dash')
  return {}
}
