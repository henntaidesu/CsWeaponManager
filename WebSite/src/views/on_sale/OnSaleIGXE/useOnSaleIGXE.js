import { ref, computed, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import axios from 'axios'
import { API_CONFIG, apiUrls } from '@/config/api.js'
import { IGXE_TABS } from './tabs.js'

export function useOnSaleIGXE() {
  const loading = ref(false)
  const submitting = ref(false)
  const accountList = ref([])
  const selectedAccount = ref('')
  const searchText = ref('')
  const selectedTab = ref('sale')
  const rows = ref([])
  const counts = ref({})
  const selection = ref([])

  // 改价弹窗：每件一行，可编辑字段由当前分类的 reprice.fields 决定
  const repriceVisible = ref(false)
  const repriceForms = ref([])

  const tabs = IGXE_TABS
  const currentTab = computed(() => tabs.find(t => t.value === selectedTab.value) || tabs[0])
  const steamId = computed(() => accountList.value.find(a => a.id === selectedAccount.value)?.steam_id || '')

  const displayRows = computed(() => {
    const keyword = searchText.value.trim().toLowerCase()
    if (!keyword) return rows.value
    return rows.value.filter(r =>
      (r.market_name || '').toLowerCase().includes(keyword) ||
      (r.market_hash_name || '').toLowerCase().includes(keyword)
    )
  })

  const stats = computed(() => {
    const priceKey = currentTab.value.columns.find(c => c.money)?.key
    const total = priceKey
      ? displayRows.value.reduce((sum, r) => sum + (parseFloat(r[priceKey]) || 0), 0)
      : 0
    return { count: displayRows.value.length, total: total.toFixed(2) }
  })

  const loadAccountList = async () => {
    try {
      const response = await axios.get(apiUrls.getIgxeAccounts())
      if (response.data?.success) {
        accountList.value = response.data.data || []
        if (accountList.value.length > 0) {
          selectedAccount.value = accountList.value[0].id
          loadRows()
        } else {
          ElMessage.warning('没有找到IGXE账号，请先在 设置-数据来源 添加')
        }
      }
    } catch (error) {
      ElMessage.error('加载账号列表失败: ' + error.message)
    }
  }

  const loadRows = async () => {
    if (!steamId.value) return
    const tab = currentTab.value
    loading.value = true
    rows.value = []
    selection.value = []
    try {
      const response = await axios.post(tab.list(), { steamID: steamId.value })
      // 切走了就丢弃这次结果，避免旧分类的数据覆盖新分类
      if (tab.value !== selectedTab.value) return
      if (response.data?.success) {
        rows.value = response.data.data?.items || []
        counts.value = { ...counts.value, [tab.value]: rows.value.length }
      } else {
        ElMessage.error(response.data?.message || '加载失败')
      }
    } catch (error) {
      ElMessage.error('加载失败: ' + (error.response?.data?.message || error.message))
    } finally {
      if (tab.value === selectedTab.value) loading.value = false
    }
  }

  const handleAccountChange = () => {
    counts.value = {}
    loadRows()
  }

  const handleTabChange = (value) => {
    if (selectedTab.value === value) return
    selectedTab.value = value
    loadRows()
  }

  const handleSelectionChange = (val) => {
    selection.value = val
  }

  // 提交写操作；Spider 返回 needConfirmLowPrice / needConfirm 时弹二次确认后带确认标记重发
  const postWithConfirm = async (url, payload) => {
    const send = async (confirmed) => {
      try {
        const res = await axios.post(url, confirmed ? { ...payload, confirmLowPrice: true, confirmed: true } : payload)
        return res.data
      } catch (error) {
        if (error.response?.data) return error.response.data
        throw error
      }
    }
    let data = await send(false)
    if (!data.success && (data.needConfirmLowPrice || data.needConfirm)) {
      try {
        await ElMessageBox.confirm(data.message, '价格确认', {
          confirmButtonText: '继续提交',
          cancelButtonText: '返回修改',
          type: 'warning'
        })
      } catch {
        return null
      }
      data = await send(true)
    }
    return data
  }

  const openReprice = (targets) => {
    const list = targets && targets.length ? targets : selection.value
    if (!list.length) {
      ElMessage.warning('请先选择饰品')
      return
    }
    const fields = currentTab.value.reprice.fields
    repriceForms.value = list.map(row => {
      const form = { row }
      fields.forEach(f => { form[f.key] = row[f.key] ?? '' })
      return form
    })
    repriceVisible.value = true
  }

  const confirmReprice = async () => {
    const { reprice } = currentTab.value
    const items = []
    for (const form of repriceForms.value) {
      const item = { ...form.row }
      for (const f of reprice.fields) {
        const num = Number(form[f.key])
        if (!(num > 0) || (f.integer && !Number.isInteger(num))) {
          ElMessage.warning(`${form.row.market_name || form.row.id} 的${f.label}无效`)
          return
        }
        item[f.key] = form[f.key]
      }
      items.push(item)
    }
    submitting.value = true
    try {
      const data = await postWithConfirm(reprice.url(), { steamID: steamId.value, items })
      if (!data) return
      if (data.success) {
        ElMessage.success(data.message || '修改成功')
        repriceVisible.value = false
        loadRows()
      } else {
        ElMessage.error(data.message || '修改失败')
      }
    } catch (error) {
      ElMessage.error('修改失败: ' + error.message)
    } finally {
      submitting.value = false
    }
  }

  const runAction = async (action, targets) => {
    const list = targets && targets.length ? targets : selection.value
    if (!list.length) {
      ElMessage.warning('请先选择饰品')
      return
    }
    const title = list.length === 1 ? `“${list[0].market_name || list[0].id}”` : `选中的 ${list.length} 件`
    try {
      await ElMessageBox.confirm(`确定要${action.confirm}${title}吗？`, `确认${action.confirm}`, {
        confirmButtonText: '确定',
        cancelButtonText: '取消',
        type: 'warning'
      })
    } catch {
      return
    }
    submitting.value = true
    try {
      const data = await postWithConfirm(action.url(), {
        steamID: steamId.value,
        ids: list.map(r => r.id),
        items: list
      })
      if (!data) return
      if (data.success) {
        ElMessage.success(data.message || `${action.label}成功`)
        loadRows()
      } else {
        ElMessage.error(data.message || `${action.label}失败`)
      }
    } catch (error) {
      ElMessage.error(`${action.label}失败: ` + error.message)
    } finally {
      submitting.value = false
    }
  }

  const getImage = (row) => {
    if (row.icon_url) return row.icon_url
    if (!row.market_hash_name) return null
    return `${API_CONFIG.baseURL}/weapon_imgs/${encodeURIComponent(row.market_hash_name)}.png`
  }

  const formatCell = (row, col) => {
    const value = row[col.key]
    if (value === null || value === undefined || value === '') return '-'
    if (col.money) return `¥${(parseFloat(value) || 0).toFixed(2)}`
    return col.suffix ? `${value}${col.suffix}` : value
  }

  const accessoryNames = (value) => {
    if (!value) return []
    let list = value
    if (typeof value === 'string') {
      try { list = JSON.parse(value) } catch { return [] }
    }
    return Array.isArray(list) ? list.map(s => s.name).filter(Boolean) : []
  }

  onMounted(loadAccountList)

  return {
    tabs,
    loading,
    submitting,
    accountList,
    selectedAccount,
    searchText,
    selectedTab,
    currentTab,
    counts,
    selection,
    displayRows,
    stats,
    repriceVisible,
    repriceForms,
    loadRows,
    handleAccountChange,
    handleTabChange,
    handleSelectionChange,
    openReprice,
    confirmReprice,
    runAction,
    getImage,
    formatCell,
    accessoryNames
  }
}
