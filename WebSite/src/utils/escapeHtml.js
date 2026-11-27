// 转义 HTML 特殊字符，用于把外部数据拼进 dangerouslyUseHTMLString 的消息框
export const escapeHtml = (value) => String(value ?? '').replace(
  /[&<>"']/g,
  (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
)

// 图片 URL 只允许 http/https，其余返回空串；返回值已做 HTML 转义，可直接放进属性
export const safeImgUrl = (url) => {
  const s = String(url ?? '').trim()
  return /^https?:\/\//i.test(s) ? escapeHtml(s) : ''
}

export default escapeHtml
