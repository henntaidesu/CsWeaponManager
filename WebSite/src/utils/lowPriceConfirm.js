// 改价低价确认：新价格低于原价 70% 时需用户二次确认，并在请求体带 confirmLowPrice: true（与 Spider 改价接口的契约）
import axios from 'axios'
import { ElMessageBox } from 'element-plus'
import { escapeHtml } from './escapeHtml.js'

export const LOW_PRICE_RATIO = 0.7

// 按「分」取整，避免浮点误差
export const roundToCent = (x) => Math.round(Number(x) * 100) / 100

// 兼容 239 / '239.00' / '¥239' 等格式，解析失败返回 NaN
const toNumber = (v) => {
  if (typeof v === 'number') return v
  const m = String(v ?? '').match(/[\d.]+/)
  return m ? parseFloat(m[0]) : NaN
}

/**
 * 检查改价是否触发低价阈值，触发时弹框确认
 * @param {Array<{name: string, oldPrice: any, newPrice: any}>} items
 * @returns {Promise<object|null>} 未触发返回 {}；用户确认返回 { confirmLowPrice: true }；用户取消返回 null
 */
export const confirmLowPriceIfNeeded = async (items) => {
  const lows = items.filter(({ oldPrice, newPrice }) => {
    const o = toNumber(oldPrice)
    const n = toNumber(newPrice)
    return o > 0 && !isNaN(n) && n < o * LOW_PRICE_RATIO
  })
  if (lows.length === 0) return {}

  const MAX_LINES = 20
  const lines = lows.slice(0, MAX_LINES).map(({ name, oldPrice, newPrice }) => {
    const o = toNumber(oldPrice)
    const n = toNumber(newPrice)
    const drop = ((1 - n / o) * 100).toFixed(1)
    return `${escapeHtml(name || '-')}：¥${o.toFixed(2)} → <span style="color:#F56C6C;font-weight:bold;">¥${n.toFixed(2)}</span>（降 ${drop}%）`
  })
  if (lows.length > MAX_LINES) lines.push(`…… 等共 ${lows.length} 件`)

  try {
    await ElMessageBox.confirm(
      `以下饰品的新价格低于原价的 70%，请确认是否继续改价：<br><br>${lines.join('<br>')}`,
      '确认低价改价',
      {
        confirmButtonText: '确认改价',
        cancelButtonText: '取消',
        type: 'warning',
        dangerouslyUseHTMLString: true
      }
    )
    return { confirmLowPrice: true }
  } catch {
    return null
  }
}

/**
 * 发送改价请求：先在前端做低价确认；若前端拿不到原价、后端仍以 needConfirmLowPrice 拒绝，
 * 则展示后端提示，确认后带 confirmLowPrice 重试一次
 * @returns {Promise<import('axios').AxiosResponse|null>} 用户取消返回 null
 */
export const postChangePrice = async (url, body, items) => {
  const flag = await confirmLowPriceIfNeeded(items)
  if (flag === null) return null
  try {
    return await axios.post(url, { ...body, ...flag })
  } catch (error) {
    const data = error.response?.data
    if (!flag.confirmLowPrice && error.response?.status === 400 && data?.needConfirmLowPrice) {
      try {
        await ElMessageBox.confirm(String(data.message || '新价格低于当前价的 70%，是否仍然改价？'), '确认低价改价', {
          confirmButtonText: '确认改价',
          cancelButtonText: '取消',
          type: 'warning'
        })
      } catch {
        return null
      }
      return await axios.post(url, { ...body, confirmLowPrice: true })
    }
    throw error
  }
}
