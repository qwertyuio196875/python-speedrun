/**
 * 轻量的全局反馈：toast 提示 + promise 化的确认对话框。
 * 替代原先的 Element Plus ElMessage / ElMessageBox，保持同一套视觉语言。
 */
import { reactive } from 'vue'

/* ============ toast ============ */
export const toasts = reactive([])
let toastSeq = 0

export function showToast(message, { type = 'success', duration = 1800 } = {}) {
  const id = ++toastSeq
  toasts.push({ id, message, type })
  window.setTimeout(() => {
    const i = toasts.findIndex((t) => t.id === id)
    if (i > -1) toasts.splice(i, 1)
  }, duration)
}

/* ============ 对话框 ============ */
export const dialog = reactive({
  open: false,
  title: '',
  message: '',
  confirmText: '确定',
  cancelText: '取消',
  danger: false,
  showCancel: true,
  resolve: null,
})

/**
 * 打开对话框，返回 Promise<boolean>：确认为 true，取消/Esc/点遮罩为 false。
 */
export function showDialog({
  title = '',
  message = '',
  confirmText = '确定',
  cancelText = '取消',
  danger = false,
  showCancel = true,
} = {}) {
  return new Promise((resolve) => {
    Object.assign(dialog, { open: true, title, message, confirmText, cancelText, danger, showCancel, resolve })
  })
}

export function settleDialog(ok) {
  if (!dialog.open) return
  dialog.open = false
  const resolve = dialog.resolve
  dialog.resolve = null
  resolve?.(ok)
}
