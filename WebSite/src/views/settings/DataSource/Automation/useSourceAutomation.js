import { ref, computed, onMounted, onUnmounted } from 'vue'
import { ElMessage } from 'element-plus'
import axios from 'axios'
import { apiUrls } from '@/config/api.js'

// 执行间隔选项（分钟）
export const INTERVAL_OPTIONS = [
  { label: '5分钟', value: 5 },
  { label: '15分钟', value: 15 },
  { label: '30分钟', value: 30 },
  { label: '1小时', value: 60 },
  { label: '3小时', value: 180 },
  { label: '6小时', value: 360 },
  { label: '12小时', value: 720 },
  { label: '24小时', value: 1440 }
]

// 每种数据源类型可配置的自动化方法；field 为任务 config 中保存数据源 dataID 的字段
const SOURCE_CATALOG = {
  steam: [
    { automateType: 'auto_update', taskType: 'update_steam_inventory', methodLabel: '更新Steam库存', field: 'selectedSteamConfig' },
    { automateType: 'auto_refresh_auth', taskType: '', methodLabel: '更新Steam认证', field: 'selectedSteamConfig' }
  ],
  youpin: [
    { automateType: 'auto_update', taskType: 'fetch_yyyp_price', methodLabel: '获取悠悠有品价格', field: 'selectedSteamConfig' },
    { automateType: 'auto_fetch', taskType: 'collect_youpin', methodLabel: '悠悠有品数据采集', field: 'selectedDataSource' },
    { automateType: 'auto_platform_price', taskType: 'platform_youpin_price', methodLabel: '更新悠悠有品饰品价格', field: 'selectedDataSource' }
  ],
  buff: [
    { automateType: 'auto_update', taskType: 'fetch_buff_price', methodLabel: '获取BUFF价格', field: 'selectedSteamConfig' },
    { automateType: 'auto_fetch', taskType: 'collect_buff', methodLabel: 'BUFF数据采集', field: 'selectedDataSource' },
    { automateType: 'auto_platform_price', taskType: 'platform_buff_price', methodLabel: '更新BUFF饰品价格', field: 'selectedDataSource' }
  ],
  igxe: [
    { automateType: 'auto_fetch', taskType: 'collect_igxe', methodLabel: 'IGXE数据采集', field: 'selectedDataSource' }
  ]
}

// 账号级自动化（绑定搜索配置的爬取账号，不对应某个数据源卡片）
const ACCOUNT_CATALOG = [
  { automateType: 'auto_search_weapon', taskType: 'search_weapon_rename', methodLabel: '自动搜素饰品改名', configKey: 'rename', field: 'selectedSearchConfig' },
  { automateType: 'auto_search_weapon', taskType: 'search_weapon_pendant', methodLabel: '自动搜素饰品挂件', configKey: 'pendant', field: 'selectedSearchConfig' }
]

// 库存组件价格更新（auto_stock_price）的价格来源
export const STOCK_PRICE_SOURCE_OPTIONS = [
  { label: '从CSQAQ获取', value: 'csqaq' },
  { label: '从数据库同步(悠悠+BUFF)', value: 'database' }
]

// 数据源页面的自动化配置：任务按数据源卡片 / Steam 分组 / 独立任务展示
export function useSourceAutomation(dataSources) {
  const tasks = ref([])
  const renameSearchConfigs = ref([])
  const pendantSearchConfigs = ref([])
  const stoppingGroup = ref('') // 正在一键停止的分组 key

  const normalizeConfigValue = (value) => {
    if (!value) return {}
    if (typeof value === 'string') {
      try {
        return JSON.parse(value)
      } catch {
        return {}
      }
    }
    return value
  }

  const crawlAccountId = (searchConfig) => {
    const v = searchConfig?.config || {}
    return v.crawl_account_id || v.steam_id || v.steamId || ''
  }

  const fetchSearchConfigs = async (key1) => {
    try {
      const response = await axios.get(apiUrls.autoManagerSearchConfigs(), { params: { key1 } })
      if (Array.isArray(response.data?.data)) {
        return response.data.data.map(item => ({
          dataID: item.id,
          dataName: item.dataName,
          config: normalizeConfigValue(item.value)
        }))
      }
    } catch (error) {
      console.error(`加载${key1}配置列表失败:`, error)
    }
    return []
  }

  const loadSearchConfigs = async () => {
    const [rename, pendant] = await Promise.all([
      fetchSearchConfigs('spider_rename'),
      fetchSearchConfigs('spider_pendant')
    ])
    renameSearchConfigs.value = rename
    pendantSearchConfigs.value = pendant
  }

  // 加载任务列表 + 正在执行的任务
  const loadTasks = async () => {
    try {
      const [listRes, execRes] = await Promise.all([
        axios.get(apiUrls.autoManagerTaskList()),
        axios.get(apiUrls.autoManagerExecutingTasks()).catch(() => null)
      ])
      if (!listRes.data.success || !Array.isArray(listRes.data.data)) return
      const executingIds = new Set(
        Array.isArray(execRes?.data?.data) ? execRes.data.data.map(t => t.taskId) : []
      )
      tasks.value = listRes.data.data.map(t => ({
        id: t.taskId,
        automateType: t.automateType,
        taskName: t.taskName,
        interval: t.config?.interval,
        config: t.config || {},
        status: executingIds.has(t.taskId) ? '执行中' : (t.enabled ? '运行中' : '已停止')
      }))
    } catch (error) {
      console.error('加载自动化任务失败:', error)
    }
  }

  // 任务是否绑定到某个配置ID（兼容历史多选字段 selectedDataSources）
  const taskBoundTo = (task, field, configId) => {
    const id = String(configId)
    if (String(task.config[field] ?? '') === id) return true
    return field === 'selectedDataSource' &&
      Array.isArray(task.config.selectedDataSources) &&
      task.config.selectedDataSources.some(x => String(x) === id)
  }

  const buildItem = (entry, configId, available) => {
    const task = available
      ? tasks.value.find(t =>
          t.automateType === entry.automateType &&
          (t.config.selectedTask || '') === entry.taskType &&
          taskBoundTo(t, entry.field, configId)
        ) || null
      : null
    let status
    if (task) status = task.status === '已停止' ? 'stopped' : 'running'
    else status = available ? 'uncreated' : 'unavailable'
    return { ...entry, key: `${entry.automateType}:${entry.taskType}`, configId, available, task, status }
  }

  // 库存组件价格更新：不绑定账号，挂在 CSQAQ 数据源下（同类任务只取第一个）
  const buildStockItem = () => {
    const task = tasks.value.find(t => t.automateType === 'auto_stock_price') || null
    return {
      kind: 'stock',
      key: 'auto_stock_price',
      automateType: 'auto_stock_price',
      taskType: '',
      methodLabel: '更新库存组件价格',
      available: true,
      task,
      status: task ? (task.status === '已停止' ? 'stopped' : 'running') : 'uncreated'
    }
  }

  // 某个数据源可配置的自动化
  const hasSourceAutomation = (source) => !!SOURCE_CATALOG[source?.type] || source?.type === 'csqaq'
  const getSourceAutomations = (source) => {
    if (source?.type === 'csqaq') return [buildStockItem()]
    return (SOURCE_CATALOG[source?.type] || []).map(entry => buildItem(entry, source.dataID, true))
  }
  const countRunning = (items) => items.filter(i => i.status === 'running').length
  const getSourceRunningCount = (source) => countRunning(getSourceAutomations(source))

  // 某个 Steam 分组的账号级自动化（搜索配置的爬取账号 = 该 SteamID）
  const getAccountAutomations = (steamID) =>
    ACCOUNT_CATALOG.map(entry => {
      const list = entry.configKey === 'rename' ? renameSearchConfigs.value : pendantSearchConfigs.value
      const cfg = list.find(c => String(crawlAccountId(c)) === String(steamID))
      return buildItem(entry, cfg?.dataID || '', !!cfg)
    })

  // 创建自动化（enabled=true 时创建后立即启用）
  const createAutomation = async (item, { interval = 30, syncHistory = true, source = 'csqaq' } = {}, enabled = false) => {
    if (!item.available) {
      ElMessage.warning('未配置对应数据源，无法创建')
      return false
    }
    try {
      const config = item.kind === 'stock'
        ? { source, interval: Number(interval) || 60 }
        : {
            selectedTask: item.taskType,
            selectedSteamConfig: item.field === 'selectedSteamConfig' ? item.configId : '',
            selectedDataSource: item.field === 'selectedDataSource' ? item.configId : '',
            selectedSearchConfig: item.field === 'selectedSearchConfig' ? item.configId : '',
            interval: Number(interval) || 30,
            syncHistory
          }
      const response = await axios.post(apiUrls.autoManagerCreateTask(), {
        taskName: item.methodLabel,
        automateType: item.automateType,
        config,
        enabled
      })
      if (response.data.success) {
        ElMessage.success(enabled ? `已启用「${item.methodLabel}」` : `已创建「${item.methodLabel}」(停止状态)`)
        await loadTasks()
        return true
      }
      ElMessage.error('创建失败: ' + (response.data.message || '未知错误'))
    } catch (error) {
      console.error('创建自动化失败:', error)
      ElMessage.error('创建失败: ' + error.message)
    }
    return false
  }

  // 启动 / 停止（后端 toggle）
  const toggleTask = async (task, silent = false) => {
    try {
      const response = await axios.post(apiUrls.autoManagerToggleTask(task.id))
      if (response.data.success) {
        if (!silent) ElMessage.success(task.status === '已停止' ? '任务已启用,后台将立即执行一次' : '任务已停止')
        return true
      }
      if (!silent) ElMessage.error('操作失败: ' + (response.data.message || '未知错误'))
    } catch (error) {
      console.error('切换任务状态失败:', error)
      if (!silent) ElMessage.error('操作失败: ' + (error.response?.data?.message || error.message))
    }
    return false
  }

  const startTask = async (task) => {
    if (task.status !== '已停止') return false
    if (!(await toggleTask(task))) return false
    await loadTasks()
    return true
  }

  const stopTask = async (task) => {
    if (task.status === '已停止') return false
    if (!(await toggleTask(task))) return false
    await loadTasks()
    return true
  }

  // 一键停止某个数据源组内所有运行中的自动化
  const stopGroupTasks = async (groupKey, items) => {
    const running = items.filter(i => i.task && i.task.status !== '已停止').map(i => i.task)
    if (!running.length) {
      ElMessage.info('该组暂无运行中的自动化')
      return
    }
    stoppingGroup.value = groupKey
    try {
      let ok = 0
      for (const t of running) {
        if (await toggleTask(t, true)) ok++
      }
      await loadTasks()
      ElMessage.success(`已停止 ${ok}/${running.length} 个自动化`)
    } finally {
      stoppingGroup.value = ''
    }
  }

  // 修改已创建任务的配置（修改即生效）
  const updateTaskConfig = async (task, patch, successMsg) => {
    const newConfig = { ...task.config, ...patch }
    try {
      const response = await axios.put(apiUrls.autoManagerUpdateTask(task.id), {
        taskName: task.taskName,
        automateType: task.automateType,
        config: newConfig
      })
      if (response.data.success) {
        task.config = newConfig
        task.interval = newConfig.interval
        ElMessage.success(successMsg)
        return
      }
      ElMessage.error('更新失败: ' + (response.data.message || '未知错误'))
    } catch (error) {
      console.error('更新任务配置失败:', error)
      ElMessage.error('更新失败: ' + error.message)
    }
  }

  const updateTaskInterval = (task, interval) => {
    const newInterval = Number(interval)
    if (!newInterval || newInterval < 1) return
    return updateTaskConfig(task, { interval: newInterval }, '执行间隔已更新')
  }

  const updateStockSource = (task, source) =>
    updateTaskConfig(task, { source }, '价格来源已更新')

  // 每 5 秒刷新任务状态
  let refreshTimer = null
  onMounted(async () => {
    await Promise.all([loadSearchConfigs(), loadTasks()])
    refreshTimer = setInterval(loadTasks, 5000)
  })
  onUnmounted(() => {
    if (refreshTimer) clearInterval(refreshTimer)
  })

  return {
    tasks,
    stoppingGroup,
    hasSourceAutomation,
    getSourceAutomations,
    getSourceRunningCount,
    getAccountAutomations,
    createAutomation,
    startTask,
    stopTask,
    stopGroupTasks,
    updateTaskInterval,
    updateStockSource
  }
}
