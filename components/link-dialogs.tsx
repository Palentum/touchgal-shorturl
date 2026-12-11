'use client'

import { useId } from 'react'
import {
  createLinkAction,
  deleteLinkAction,
  updateLinkAction
} from '~/app/(console)/dash/actions'
import {
  DESCRIPTION_MAX_LENGTH,
  DESTINATION_MAX_LENGTH,
  LINK_STATUS,
  LINK_STATUS_LABEL
} from '~/constants/link'
import { FormDialog } from './form-dialog'
import type { LinkStatus } from '~/constants/link'

// 网址、别名这类标识符不要自动纠错、自动大写
const IDENTIFIER_INPUT = {
  autoComplete: 'off',
  autoCapitalize: 'none',
  autoCorrect: 'off',
  spellCheck: false
} as const

const joinIds = (...ids: (string | undefined)[]) =>
  ids.filter(Boolean).join(' ') || undefined

export const CreateLinkDialog = () => {
  const fieldId = useId()
  return (
    <FormDialog
      triggerLabel="新建短链"
      triggerClassName="btn btn-primary"
      title="新建短链"
      submitLabel="创建短链"
      pendingLabel="创建中…"
      action={createLinkAction}
    >
      {(errorId) => (
        <>
          <div className="grid gap-1.5">
            <label htmlFor={`${fieldId}-destination`} className="font-medium">
              目标地址
            </label>
            <input
              id={`${fieldId}-destination`}
              name="destinationUrl"
              type="url"
              required
              maxLength={DESTINATION_MAX_LENGTH}
              placeholder="https://"
              className="input"
              aria-describedby={errorId}
              data-autofocus=""
              {...IDENTIFIER_INPUT}
            />
          </div>
          <div className="grid gap-1.5">
            <label htmlFor={`${fieldId}-alias`} className="font-medium">
              自定义别名 <span className="font-normal text-muted">(可选)</span>
            </label>
            <input
              id={`${fieldId}-alias`}
              name="alias"
              pattern="[A-Za-z0-9_\-]{4,32}"
              maxLength={32}
              className="input font-mono"
              aria-describedby={joinIds(`${fieldId}-alias-hint`, errorId)}
              {...IDENTIFIER_INPUT}
            />
            <p id={`${fieldId}-alias-hint`} className="text-xs text-muted">
              4-32 位字母、数字、下划线或连字符; 留空则随机生成
            </p>
          </div>
          <div className="grid gap-1.5">
            <label htmlFor={`${fieldId}-description`} className="font-medium">
              备注 <span className="font-normal text-muted">(可选)</span>
            </label>
            <textarea
              id={`${fieldId}-description`}
              name="description"
              rows={2}
              maxLength={DESCRIPTION_MAX_LENGTH}
              className="input"
              aria-describedby={errorId}
            />
          </div>
        </>
      )}
    </FormDialog>
  )
}

export interface EditableLink {
  id: number
  alias: string
  destinationUrl: string
  description: string
  status: LinkStatus
}

export const EditLinkDialog = ({ link }: { link: EditableLink }) => {
  const fieldId = useId()
  return (
    <FormDialog
      triggerLabel="编辑"
      triggerAriaLabel={`编辑 ${link.alias}`}
      triggerClassName="btn btn-quiet"
      title="编辑短链"
      submitLabel="保存修改"
      pendingLabel="保存中…"
      action={updateLinkAction}
    >
      {(errorId) => (
        <>
          <input type="hidden" name="id" value={link.id} />
          <p className="text-muted">
            别名{' '}
            <code className="font-mono font-semibold text-accent">
              {link.alias}
            </code>{' '}
            · 已发出的短链地址不可修改
          </p>
          <div className="grid gap-1.5">
            <label htmlFor={`${fieldId}-destination`} className="font-medium">
              目标地址
            </label>
            <input
              id={`${fieldId}-destination`}
              name="destinationUrl"
              type="url"
              required
              maxLength={DESTINATION_MAX_LENGTH}
              defaultValue={link.destinationUrl}
              className="input"
              aria-describedby={errorId}
              data-autofocus=""
              {...IDENTIFIER_INPUT}
            />
          </div>
          <div className="grid gap-1.5">
            <label htmlFor={`${fieldId}-description`} className="font-medium">
              备注 <span className="font-normal text-muted">(可选)</span>
            </label>
            <textarea
              id={`${fieldId}-description`}
              name="description"
              rows={2}
              maxLength={DESCRIPTION_MAX_LENGTH}
              defaultValue={link.description}
              className="input"
              aria-describedby={errorId}
            />
          </div>
          <fieldset
            aria-describedby={joinIds(`${fieldId}-status-hint`, errorId)}
          >
            <legend className="font-medium">状态</legend>
            <div className="mt-1.5 flex gap-5">
              {[LINK_STATUS.ACTIVE, LINK_STATUS.DISABLED].map((status) => (
                <label
                  key={status}
                  className="inline-flex min-h-9 items-center gap-2"
                >
                  <input
                    type="radio"
                    name="status"
                    value={status}
                    defaultChecked={link.status === status}
                    className="size-4"
                  />
                  {LINK_STATUS_LABEL[status]}
                </label>
              ))}
            </div>
            <p id={`${fieldId}-status-hint`} className="text-xs text-muted">
              停用后访问该短链会提示已停用, 随时可以重新启用
            </p>
          </fieldset>
        </>
      )}
    </FormDialog>
  )
}

export const DeleteLinkDialog = ({
  id,
  alias
}: {
  id: number
  alias: string
}) => (
  <FormDialog
    triggerLabel="删除"
    triggerAriaLabel={`删除 ${alias}`}
    triggerClassName="btn btn-quiet btn-quiet-danger"
    title="删除短链"
    submitLabel="删除短链"
    pendingLabel="删除中…"
    danger
    action={deleteLinkAction}
  >
    {() => (
      <>
        <input type="hidden" name="id" value={id} />
        <p>
          确定删除短链{' '}
          <code className="font-mono font-semibold text-accent">{alias}</code>{' '}
          吗? 删除后这个地址立即失效, 无法恢复
        </p>
        <p className="text-muted">只是暂时不用的话, 可以改为停用</p>
      </>
    )}
  </FormDialog>
)
