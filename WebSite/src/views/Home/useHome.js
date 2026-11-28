import { ref, computed, onMounted, onUnmounted, nextTick, watch } from 'vue'
import axios from 'axios'
import { API_CONFIG, apiUrls } from '@/config/api.js'
import * as echarts from 'echarts'
import { getDeviceType, applyDeviceClass, watchDeviceType } from '@/utils/deviceDetect.js'
import { buffNetPrice } from '@/utils/platformFee.js'


export function useHome() {
  const buyStats = ref({
    totalAmount: '0.00',
    totalCount: 0
  })
  const sellStats = ref({
    totalAmount: '0.00',
    totalCount: 0
  })
  const inventoryStats = ref({
    totalCount: 0,
    total_price: '0.00',
    yyyp_price: '0.00',
    yyyp_diff: '0.00',
    buff_price: '0.00',
    buff_diff: '0.00',
    steam_price: '0.00',
    steam_diff: '0.00'
  })
  const componentStats = ref({
    totalCount: 0,
    yyyp_price: '0.00',
    buff_price: '0.00',
    steam_price: '0.00'
  })
  
  // 计算总库存数量（库存 + 组件）
  const totalInventoryCount = computed(() => {
    return (inventoryStats.value?.totalCount || 0) + (componentStats.value?.totalCount || 0)
  })

  // 计算总悠悠有品价格（库存 + 组件）
  const totalYyypPrice = computed(() => {
    const inventoryPrice = parseFloat(inventoryStats.value?.yyyp_price || 0)
    const componentPrice = parseFloat(componentStats.value?.yyyp_price || 0)
    return (inventoryPrice + componentPrice).toFixed(2)
  })

  // 计算总悠悠有品价差（库存）
  const totalYyypDiff = computed(() => {
    return inventoryStats.value?.yyyp_diff || '0.00'
  })

  // 计算总BUFF价格（库存 + 组件）
  const totalBuffPrice = computed(() => {
    const inventoryPrice = parseFloat(inventoryStats.value?.buff_price || 0)
    const componentPrice = parseFloat(componentStats.value?.buff_price || 0)
    return (inventoryPrice + componentPrice).toFixed(2)
  })

  // 计算总BUFF价差（库存）
  const totalBuffDiff = computed(() => {
    return inventoryStats.value?.buff_diff || '0.00'
  })
  const steamIdList = ref([])
  const selectedSteamId = ref('')
  const selectedInventorySteamId = ref('all') // 库存图表的Steam ID选择
  const selectedComponentSteamId = ref('all') // 组件图表的Steam ID选择
  const selectedBuySteamId = ref('all') // 购入图表的Steam ID选择
  const selectedSellSteamId = ref('all') // 出售图表的Steam ID选择
  const inventoryChartRef = ref(null)
  const componentChartRef = ref(null)
  const buyChartRef = ref(null)
  const sellChartRef = ref(null)
  let inventoryChart = null
  let componentChart = null
  let buyChart = null
  let sellChart = null

  // 图表模式切换
  const inventoryChartMode = ref('value') // 'value' 或 'count'
  const componentChartMode = ref('value') // 'value' 或 'count'
  const buyChartMode = ref('value') // 'value' 或 'count'
  const sellChartMode = ref('value') // 'value' 或 'count'
  
  // 数据源选择
  const dataSource = ref('inventory') // 'inventory' 或 'components'
  
  // 饰品列表相关
  const itemListVisible = ref(false)
  const selectedRange = ref('')
  const filteredItems = ref([])
  const displayedItems = ref([])
  const allInventoryData = ref([])
  const allComponentsData = ref([])
  const allBuyData = ref([])
  const allSellData = ref([])
  // 投资组合分析用的全量数据（不受各饼图账号筛选影响）
  const analyticsInventory = ref([])
  const analyticsComponents = ref([])
  const analyticsBuy = ref([])
  const analyticsSell = ref([])
  const dialogScrollRef = ref(null)
  const loadingMore = ref(false)
  const pageSize = 50
  const currentDisplayPage = ref(1)

  // 图表统计数据
  const inventoryChartStats = ref({
    totalCount: 0,
    totalValue: '0.00'
  })
  const componentChartStats = ref({
    totalCount: 0,
    totalValue: '0.00'
  })
  const buyChartStats = ref({
    totalCount: 0,
    totalValue: '0.00'
  })
  const sellChartStats = ref({
    totalCount: 0,
    totalValue: '0.00'
  })

  // 加载购买统计数据
  const loadBuyStats = async () => {
    try {
      const response = await axios.get(apiUrls.homeBuyStats())
      if (response.data) {
        buyStats.value = {
          totalAmount: response.data.total_amount?.toFixed(2) || '0.00',
          totalCount: response.data.total_count || 0
        }
      }
    } catch (error) {
      console.error('加载购买统计失败:', error)
      // 保持默认值
      buyStats.value = {
        totalAmount: '0.00',
        totalCount: 0
      }
    }
  }

  // 加载出售统计数据 - 已停用：后端接口不再需要
  // const loadSellStats = async () => {
  //   try {
  //     const response = await axios.get(`${API_CONFIG.BASE_URL}/webSellV1/getSellStats`)
  //     if (response.data) {
  //       sellStats.value = {
  //         totalAmount: response.data.total_amount?.toFixed(2) || '0.00',
  //         totalCount: response.data.total_count || 0
  //       }
  //     }
  //   } catch (error) {
  //     console.error('加载出售统计失败:', error)
  //     // 保持默认值
  //     sellStats.value = {
  //       totalAmount: '0.00',
  //       totalCount: 0
  //     }
  //   }
  // }

  // 加载Steam ID列表
  const loadSteamIdList = async () => {
    try {
      const response = await axios.get(apiUrls.homeSteamIds())
      if (response.data.success && response.data.data.length > 0) {
        steamIdList.value = response.data.data
        selectedSteamId.value = steamIdList.value[0].steamID
      }
    } catch (error) {
      console.error('加载Steam ID列表失败:', error)
    }
  }

  // 加载库存统计数据
  const loadInventoryStats = async (steamId = null) => {
    try {
      let inventoryData = []
      
      if (!steamId || steamId === 'all') {
        // 使用新的API获取所有数据
        const response = await axios.get(apiUrls.homeInventoryAll())
        if (response.data.success) {
          inventoryData = response.data.data
        }
      } else {
        // 获取指定Steam ID的数据
        const response = await axios.get(
          apiUrls.homeInventoryBySteamId(steamId),
          {
            params: {
              limit: 999999,
              offset: 0
            }
          }
        )
        if (response.data.success) {
          inventoryData = response.data.data
        }
      }
      
      // 根据选择的Steam ID过滤数据
      if (steamId && steamId !== 'all') {
        inventoryData = inventoryData.filter(item => item.data_user === steamId)
      }
      
      allInventoryData.value = inventoryData // 保存完整数据用于后续筛选
      if (!steamId || steamId === 'all') analyticsInventory.value = inventoryData
      
      // 计算统计数据（仅在加载全部数据时更新顶部统计卡片）
      if (!steamId || steamId === 'all') {
        let totalCount = inventoryData.length
        let buy_total = 0
        let yyyp_total = 0
        let buff_total = 0
        let buff_total_after_fee = 0
        let steam_total = 0
        
        inventoryData.forEach(item => {
          if (item.buy_price) {
            const price = parseFloat(item.buy_price)
            if (!isNaN(price)) {
              buy_total += price
            }
          }
          if (item.yyyp_price) {
            const price = parseFloat(item.yyyp_price)
            if (!isNaN(price)) {
              yyyp_total += price
            }
          }
          if (item.buff_price) {
            const price = parseFloat(item.buff_price)
            if (!isNaN(price)) {
              buff_total += price
              buff_total_after_fee += buffNetPrice(price)
            }
          }
          if (item.steam_price) {
            const price = parseFloat(item.steam_price)
            if (!isNaN(price)) {
              steam_total += price
            }
          }
        })
        
        inventoryStats.value = {
          totalCount: totalCount,
          total_price: buy_total.toFixed(2),
          yyyp_price: yyyp_total.toFixed(2),
          yyyp_diff: (yyyp_total - buy_total).toFixed(2),
          buff_price: buff_total_after_fee.toFixed(2),
          buff_diff: (buff_total_after_fee - buy_total).toFixed(2),
          steam_price: steam_total.toFixed(2),
          steam_diff: (steam_total - buy_total).toFixed(2)
        }
      }

      // 加载价格区间分析图表
      await loadInventoryChart(inventoryData)
      
      // 计算图表统计数据
      let totalCount = inventoryData.length
      let totalValue = 0
      inventoryData.forEach(item => {
        if (item.buy_price) {
          const price = parseFloat(item.buy_price)
          if (!isNaN(price)) {
            totalValue += price
          }
        }
      })
      inventoryChartStats.value = {
        totalCount: totalCount,
        totalValue: totalValue.toFixed(2)
      }
    } catch (error) {
      console.error('加载库存统计失败:', error)
      // 保持默认值
      if (!steamId || steamId === 'all') {
        inventoryStats.value = {
          totalCount: 0,
          total_price: '0.00',
          yyyp_price: '0.00',
          yyyp_diff: '0.00',
          buff_price: '0.00',
          buff_diff: '0.00',
          steam_price: '0.00',
          steam_diff: '0.00'
        }
      }
      inventoryChartStats.value = {
        totalCount: 0,
        totalValue: '0.00'
      }
    }
  }

  // 加载库存组件统计数据
  const loadComponentsStats = async (steamId = null) => {
    try {
      let componentsData = []

      if (!steamId || steamId === 'all') {
        // 使用新的API获取所有数据
        const response = await axios.get(apiUrls.homeComponentsAll())
        if (response.data.success) {
          componentsData = response.data.data
        }
      } else {
        // 获取指定Steam ID的数据
        const response = await axios.get(
          apiUrls.homeComponentsBySteamId(steamId),
          {
            params: {
              search: '',
              page: 1,
              page_size: 999999
            }
          }
        )
        if (response.data.success) {
          componentsData = response.data.data
        }
      }

      // 根据选择的Steam ID过滤数据
      if (steamId && steamId !== 'all') {
        componentsData = componentsData.filter(item => item.data_user === steamId)
      }

      allComponentsData.value = componentsData // 保存完整数据用于后续筛选
      if (!steamId || steamId === 'all') analyticsComponents.value = componentsData

      // 加载库存组件价格区间分析图表
      await loadComponentChart(componentsData)

      // 计算图表统计数据
      let totalCount = componentsData.length
      let totalValue = 0
      componentsData.forEach(item => {
        if (item.buy_price) {
          const price = parseFloat(item.buy_price)
          if (!isNaN(price)) {
            totalValue += price
          }
        }
      })
      componentChartStats.value = {
        totalCount: totalCount,
        totalValue: totalValue.toFixed(2)
      }

      // 更新顶部统计卡片的组件数量和价格（仅在加载全部数据时）
      if (!steamId || steamId === 'all') {
        let yyyp_total = 0
        let buff_total = 0
        let steam_total = 0

        componentsData.forEach(item => {
          if (item.yyyp_price) {
            const price = parseFloat(item.yyyp_price)
            if (!isNaN(price)) {
              yyyp_total += price
            }
          }
          if (item.buff_price) {
            const price = parseFloat(item.buff_price)
            if (!isNaN(price)) {
              buff_total += buffNetPrice(price) // 扣 BUFF 手续费后的实收
            }
          }
          if (item.steam_price) {
            const price = parseFloat(item.steam_price)
            if (!isNaN(price)) {
              steam_total += price
            }
          }
        })

        componentStats.value = {
          totalCount: totalCount,
          yyyp_price: yyyp_total.toFixed(2),
          buff_price: buff_total.toFixed(2),
          steam_price: steam_total.toFixed(2)
        }
      }
    } catch (error) {
      console.error('加载库存组件统计失败:', error)
      // 保持默认值
      if (!steamId || steamId === 'all') {
        componentStats.value = {
          totalCount: 0,
          yyyp_price: '0.00',
          buff_price: '0.00',
          steam_price: '0.00'
        }
      }
      componentChartStats.value = {
        totalCount: 0,
        totalValue: '0.00'
      }
    }
  }

  // 加载购入列表图表数据
  const loadBuyChartData = async (steamId = null) => {
    try {
      let buyData = []
      
      if (!steamId || steamId === 'all') {
        // 使用新的API获取所有数据
        const response = await axios.get(apiUrls.homeBuyAll())
        if (response.data.success) {
          buyData = response.data.data
        }
      } else {
        // 获取指定Steam ID的数据 - 需要从全部数据中过滤
        const response = await axios.get(apiUrls.homeBuyAll())
        if (response.data.success) {
          buyData = response.data.data.filter(item => item.data_user === steamId)
        }
      }
      
      allBuyData.value = buyData // 保存完整数据用于后续筛选
      if (!steamId || steamId === 'all') analyticsBuy.value = buyData
      
      // 加载购入价格区间分析图表
      await loadBuyChart(buyData)
      
      // 计算图表统计数据
      let totalCount = buyData.length
      let totalValue = 0
      buyData.forEach(item => {
        if (item.buy_price) {
          const price = parseFloat(item.buy_price)
          if (!isNaN(price)) {
            totalValue += price
          }
        }
      })
      buyChartStats.value = {
        totalCount: totalCount,
        totalValue: totalValue.toFixed(2)
      }
    } catch (error) {
      console.error('加载购入数据失败:', error)
    }
  }

  // 加载出售列表图表数据
  const loadSellChartData = async (steamId = null) => {
    try {
      let sellData = []
      
      if (!steamId || steamId === 'all') {
        // 使用新的API获取所有数据
        const response = await axios.get(apiUrls.homeSellAll())
        if (response.data.success) {
          sellData = response.data.data
        }
      } else {
        // 获取指定Steam ID的数据 - 需要从全部数据中过滤
        const response = await axios.get(apiUrls.homeSellAll())
        if (response.data.success) {
          sellData = response.data.data.filter(item => item.data_user === steamId)
        }
      }
      
      allSellData.value = sellData // 保存完整数据用于后续筛选
      if (!steamId || steamId === 'all') analyticsSell.value = sellData
      
      // 加载出售价格区间分析图表
      await loadSellChart(sellData)
      
      // 计算图表统计数据
      let totalCount = sellData.length
      let totalValue = 0
      sellData.forEach(item => {
        if (item.sell_price) {
          const price = parseFloat(item.sell_price)
          if (!isNaN(price)) {
            totalValue += price
          }
        }
      })
      sellChartStats.value = {
        totalCount: totalCount,
        totalValue: totalValue.toFixed(2)
      }
    } catch (error) {
      console.error('加载出售数据失败:', error)
    }
  }

  // ========== 价格区间饼图（库存 / 组件 / 购入 / 出售共用） ==========
  // 区间按 (上一档上限, 本档上限] 划分，避免 100.5 这类小数价格落空
  const PRICE_RANGES = [
    { name: '¥0-100', max: 100 },
    { name: '¥100-500', max: 500 },
    { name: '¥500-1K', max: 1000 },
    { name: '¥1K-2K', max: 2000 },
    { name: '¥2K-5K', max: 5000 },
    { name: '¥5K-1W', max: 10000 },
    { name: '¥1W-2W', max: 20000 },
    { name: '¥2W+', max: Infinity }
  ]
  // 区间是有序的：低价冷色 → 高价暖色
  const PRICE_RANGE_COLORS = ['#9ecae1', '#6baed6', '#3d85c6', '#1f5fa8', '#fdd0a2', '#fdae6b', '#f16913', '#c2410c']

  const getPrice = (item, priceKey) => {
    const p = parseFloat(item[priceKey])
    return Number.isFinite(p) && p > 0 ? p : null
  }
  const findPriceRange = (price) => PRICE_RANGES.find(r => price <= r.max)

  // 按区间筛选并合并相同饰品（点击扇区后弹窗展示）
  const filterByRange = (list, priceKey, rangeName) => groupItems(list.filter(item => {
    const p = getPrice(item, priceKey)
    return p !== null && findPriceRange(p).name === rangeName
  }))

  const buildPriceRangeOption = (list, priceKey, mode) => {
    const isValueMode = mode === 'value'
    const buckets = PRICE_RANGES.map((r, idx) => ({ ...r, idx, count: 0, totalValue: 0 }))
    let unpriced = 0
    list.forEach(item => {
      const p = getPrice(item, priceKey)
      if (p === null) { unpriced++; return }
      const b = buckets[PRICE_RANGES.indexOf(findPriceRange(p))]
      b.count++
      b.totalValue += p
    })
    const used = buckets.filter(b => b.count > 0)
    const total = used.reduce((s, b) => s + (isValueMode ? b.totalValue : b.count), 0)
    const narrow = window.innerWidth <= 1024
    const fmtMoney = (v) => v.toLocaleString('zh-CN', { maximumFractionDigits: 0 })

    const data = used.map(b => {
      const value = isValueMode ? b.totalValue : b.count
      const showLabel = !narrow && total > 0 && value / total >= 0.04 // 小扇区不画标签，避免重叠
      return {
        name: b.name,
        value,
        count: b.count,
        totalValue: b.totalValue,
        avgPrice: b.totalValue / b.count,
        itemStyle: { color: PRICE_RANGE_COLORS[b.idx] },
        label: { show: showLabel },
        labelLine: { show: showLabel }
      }
    })

    return {
      tooltip: {
        trigger: 'item',
        formatter: (params) => {
          const d = params.data
          return `<b>${params.name}</b><br/>
                  件数：${d.count} 件<br/>
                  总价值：¥${d.totalValue.toFixed(2)}<br/>
                  均价：¥${d.avgPrice.toFixed(2)}<br/>
                  占比：${params.percent}%<br/>
                  <span style="color:#888">点击查看饰品列表</span>`
        },
        backgroundColor: 'rgba(0, 0, 0, 0.85)',
        borderColor: '#333',
        textStyle: { color: '#fff' }
      },
      title: {
        text: isValueMode ? `¥${fmtMoney(total)}` : `${total}`,
        subtext: (isValueMode ? '总价值' : '有价格件数') + (unpriced > 0 ? `
另 ${unpriced} 件无价格` : ''),
        left: 'center',
        top: '37%',
        textStyle: { color: '#e6edf3', fontSize: narrow ? 15 : 18, fontWeight: 'bold' },
        subtextStyle: { color: '#7d8590', fontSize: 12 },
        itemGap: 4
      },
      legend: {
        type: 'scroll',
        bottom: 0,
        left: 'center',
        icon: 'circle',
        itemWidth: 10,
        itemHeight: 10,
        itemGap: 12,
        textStyle: { color: '#ccc', fontSize: 12 },
        pageTextStyle: { color: '#ccc' },
        pageIconColor: '#ccc',
        pageIconInactiveColor: '#555'
      },
      series: [{
        name: isValueMode ? '价格区间分布' : '数量区间分布',
        type: 'pie',
        radius: narrow ? ['42%', '66%'] : ['40%', '60%'],
        center: ['50%', '44%'],
        minAngle: 2,
        avoidLabelOverlap: true,
        itemStyle: { borderRadius: 6, borderColor: '#161b22', borderWidth: 2 },
        label: {
          color: '#ccc',
          fontSize: 11,
          alignTo: 'edge',
          edgeDistance: 6,
          lineHeight: 14,
          formatter: (p) => isValueMode
            ? `${p.name}\n¥${fmtMoney(p.data.totalValue)}`
            : `${p.name}\n${p.data.count}件`
        },
        labelLine: { length: 8, length2: 8, lineStyle: { color: '#666' } },
        emphasis: {
          scaleSize: 6,
          itemStyle: { shadowBlur: 12, shadowColor: 'rgba(0, 0, 0, 0.5)' }
        },
        data
      }]
    }
  }

  const initPriceChart = (el, filterFn) => {
    const chart = echarts.init(el)
    chart.on('click', (params) => {
      if (params.componentType === 'series') {
        selectedRange.value = params.name
        filteredItems.value = filterFn(params.name)
        initDisplayedItems()
        itemListVisible.value = true
      }
    })
    return chart
  }

  // 组合相同的饰品/组件
  const groupItems = (items) => {
    const grouped = {}
    
    items.forEach(item => {
      // 使用 steam_hash_name 作为分组键
      const key = item.steam_hash_name || item.item_name
      
      if (!grouped[key]) {
        grouped[key] = {
          ...item,
          count: 1,
          items: [item]
        }
      } else {
        grouped[key].count++
        grouped[key].items.push(item)
        
        // 累加价格
        if (item.buy_price) {
          grouped[key].buy_price = (parseFloat(grouped[key].buy_price || 0) + parseFloat(item.buy_price)).toFixed(2)
        }
        if (item.yyyp_price) {
          grouped[key].yyyp_price = (parseFloat(grouped[key].yyyp_price || 0) + parseFloat(item.yyyp_price)).toFixed(2)
        }
        if (item.buff_price) {
          grouped[key].buff_price = (parseFloat(grouped[key].buff_price || 0) + parseFloat(item.buff_price)).toFixed(2)
        }
        if (item.steam_price) {
          grouped[key].steam_price = (parseFloat(grouped[key].steam_price || 0) + parseFloat(item.steam_price)).toFixed(2)
        }
      }
    })
    
    return Object.values(grouped)
  }

  // 获取组合后的商品标题
  const getItemTitle = (item) => {
    const weaponName = (item.weapon_name || '').trim()
    const itemName = (item.item_name || '').trim()
    const parts = []

    if (weaponName && itemName) {
      if (weaponName === itemName) {
        parts.push(itemName)
      } else {
        parts.push(weaponName)
        parts.push(itemName)
      }
    } else if (weaponName) {
      parts.push(weaponName)
    } else if (itemName) {
      parts.push(itemName)
    }

    let title = parts.join(' | ')
    if (item.float_range) {
      title += ` （${item.float_range}）`
    }
    return title
  }

  // 加载库存图表
  const loadInventoryChart = async (inventoryData) => {
    await nextTick()
    if (!inventoryChartRef.value) return
    if (!inventoryChart) {
      inventoryChart = initPriceChart(inventoryChartRef.value, name => filterByRange(allInventoryData.value, 'buy_price', name))
    }
    inventoryChart.setOption(buildPriceRangeOption(inventoryData, 'buy_price', inventoryChartMode.value), true)
  }

  // 加载库存组件图表
  const loadComponentChart = async (componentsData) => {
    await nextTick()
    if (!componentChartRef.value) return
    if (!componentChart) {
      componentChart = initPriceChart(componentChartRef.value, name => filterByRange(allComponentsData.value, 'buy_price', name))
    }
    componentChart.setOption(buildPriceRangeOption(componentsData, 'buy_price', componentChartMode.value), true)
  }

  // 加载购入图表
  const loadBuyChart = async (buyData) => {
    await nextTick()
    if (!buyChartRef.value) return
    if (!buyChart) {
      buyChart = initPriceChart(buyChartRef.value, name => filterByRange(allBuyData.value, 'buy_price', name))
    }
    buyChart.setOption(buildPriceRangeOption(buyData, 'buy_price', buyChartMode.value), true)
  }

  // 加载出售图表
  const loadSellChart = async (sellData) => {
    await nextTick()
    if (!sellChartRef.value) return
    if (!sellChart) {
      sellChart = initPriceChart(sellChartRef.value, name => filterByRange(allSellData.value, 'sell_price', name))
    }
    sellChart.setOption(buildPriceRangeOption(sellData, 'sell_price', sellChartMode.value), true)
  }

  // 处理窗口大小变化（跨过 1024px 时重算饼图配置：标签显隐与半径依赖宽度）
  let lastNarrow = window.innerWidth <= 1024
  const handleResize = () => {
    const narrow = window.innerWidth <= 1024
    if (narrow !== lastNarrow) {
      lastNarrow = narrow
      loadInventoryChart(allInventoryData.value)
      loadComponentChart(allComponentsData.value)
      loadBuyChart(allBuyData.value)
      loadSellChart(allSellData.value)
    }
    if (inventoryChart) {
      inventoryChart.resize()
    }
    if (componentChart) {
      componentChart.resize()
    }
    if (buyChart) {
      buyChart.resize()
    }
    if (sellChart) {
      sellChart.resize()
    }
  }

  // ResizeObserver 用于监听容器大小变化
  let resizeObserver = null

  // 初始化 ResizeObserver
  const initResizeObserver = () => {
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        handleResize()
      })

      // 监听所有图表容器
      if (inventoryChartRef.value) {
        resizeObserver.observe(inventoryChartRef.value)
      }
      if (componentChartRef.value) {
        resizeObserver.observe(componentChartRef.value)
      }
      if (buyChartRef.value) {
        resizeObserver.observe(buyChartRef.value)
      }
      if (sellChartRef.value) {
        resizeObserver.observe(sellChartRef.value)
      }
    }
  }

  // 加载所有统计数据
  const loadAllStats = async () => {
    await loadSteamIdList()

    // 并行加载所有数据
    await Promise.all([
      loadBuyStats(),
      // loadSellStats(),  // 已停用：后端接口不再需要
      loadInventoryStats(),
      loadComponentsStats(),
      loadBuyChartData(),
      loadSellChartData()
    ])

    // 确保 DOM 已更新后，若图表容器就绪但未绘制（首次加载时 ref 可能尚未绑定），用已有数据重绘
    await nextTick()
    if (inventoryChartRef.value && !inventoryChart && allInventoryData.value.length >= 0) {
      await loadInventoryChart(allInventoryData.value)
    }
    if (componentChartRef.value && !componentChart && allComponentsData.value.length >= 0) {
      await loadComponentChart(allComponentsData.value)
    }
    if (buyChartRef.value && !buyChart && allBuyData.value.length >= 0) {
      await loadBuyChart(allBuyData.value)
    }
    if (sellChartRef.value && !sellChart && allSellData.value.length >= 0) {
      await loadSellChart(allSellData.value)
    }

    // 初始化 ResizeObserver
    await nextTick()
    initResizeObserver()
  }

  // 处理数据源切换
  const handleDataSourceChange = async () => {
    // 数据源切换时不需要重新加载，因为数据已经加载过了
  }

  // 处理库存图表Steam ID切换
  const handleInventorySteamIdChange = async () => {
    await loadInventoryStats(selectedInventorySteamId.value)
  }

  // 处理组件图表Steam ID切换
  const handleComponentSteamIdChange = async () => {
    await loadComponentsStats(selectedComponentSteamId.value)
  }

  // 处理购入图表Steam ID切换
  const handleBuySteamIdChange = async () => {
    await loadBuyChartData(selectedBuySteamId.value)
  }

  // 处理出售图表Steam ID切换
  const handleSellSteamIdChange = async () => {
    await loadSellChartData(selectedSellSteamId.value)
  }

  // 计算是否还有更多数据
  const hasMoreItems = computed(() => {
    return displayedItems.value.length < filteredItems.value.length
  })

  // 加载更多数据
  const loadMoreItems = () => {
    if (loadingMore.value || !hasMoreItems.value) {
      return
    }

    loadingMore.value = true
    
    setTimeout(() => {
      const start = currentDisplayPage.value * pageSize
      const end = start + pageSize
      const moreItems = filteredItems.value.slice(start, end)
      
      displayedItems.value = [...displayedItems.value, ...moreItems]
      currentDisplayPage.value++
      loadingMore.value = false
    }, 300) // 模拟加载延迟
  }

  // 处理弹窗滚动事件
  const handleDialogScroll = (event) => {
    const target = event.target
    const scrollTop = target.scrollTop
    const scrollHeight = target.scrollHeight
    const clientHeight = target.clientHeight
    
    // 当滚动到距离底部100px时触发加载
    if (scrollHeight - scrollTop - clientHeight < 100) {
      loadMoreItems()
    }
  }

  // 初始化显示的数据
  const initDisplayedItems = () => {
    currentDisplayPage.value = 1
    displayedItems.value = filteredItems.value.slice(0, pageSize)
    
    // 重置滚动位置
    if (dialogScrollRef.value) {
      dialogScrollRef.value.scrollTop = 0
    }
  }

  // 设备类型监听取消函数
  let unwatchDevice = null

  onMounted(async () => {
    // 应用设备类型类到 body
    const deviceType = applyDeviceClass()

    // 监听设备类型变化
    unwatchDevice = watchDeviceType((newDeviceType) => {
      // 设备类型变化时重新加载图表
      if (inventoryChart) inventoryChart.resize()
      if (componentChart) componentChart.resize()
      if (buyChart) buyChart.resize()
      if (sellChart) sellChart.resize()
    })

    // 等待 DOM 与 ref 就绪后再加载数据，避免图表容器未挂载时绘制失败
    await nextTick()
    await loadAllStats()
    // 监听窗口大小变化
    window.addEventListener('resize', handleResize)
  })

  // 监听图表模式切换
  watch(inventoryChartMode, () => {
    if (allInventoryData.value.length > 0) {
      loadInventoryChart(allInventoryData.value)
    }
  })

  watch(componentChartMode, () => {
    if (allComponentsData.value.length > 0) {
      loadComponentChart(allComponentsData.value)
    }
  })

  watch(buyChartMode, () => {
    if (allBuyData.value.length > 0) {
      loadBuyChart(allBuyData.value)
    }
  })

  watch(sellChartMode, () => {
    if (allSellData.value.length > 0) {
      loadSellChart(allSellData.value)
    }
  })

  onUnmounted(() => {
    // 移除 window resize 监听
    window.removeEventListener('resize', handleResize)

    // 取消设备类型监听
    if (unwatchDevice) {
      unwatchDevice()
    }

    // 断开 ResizeObserver
    if (resizeObserver) {
      resizeObserver.disconnect()
      resizeObserver = null
    }

    // 销毁图表实例
    if (inventoryChart) {
      inventoryChart.dispose()
      inventoryChart = null
    }
    if (componentChart) {
      componentChart.dispose()
      componentChart = null
    }
    if (buyChart) {
      buyChart.dispose()
      buyChart = null
    }
    if (sellChart) {
      sellChart.dispose()
      sellChart = null
    }
  })

  // 图片404缓存
  const image404Cache = ref(new Set())

  // 获取武器图片路径
  const getWeaponImage = (steamHashName) => {
    if (!steamHashName) {
      return null
    }
    // steam_hash_name 应当是 Steam 市场名；历史数据里可能残留平台图床 URL，
    // 那种值拼不出本地文件名，直接放弃，避免刷一片 404
    if (/^https?:\/\//i.test(steamHashName)) {
      return null
    }
    // 检查是否已经在404缓存中
    if (image404Cache.value.has(steamHashName)) {
      return null
    }
    // 将空格和竖线分别替换为下划线，并添加.png扩展名
    const imageName = steamHashName
      .replace(/\s*\|\s*/g, '___')
      .replace(/\s/g, '_')
      + '.png'

    return apiUrls.weaponImage(imageName)
  }

  // 处理图片加载错误
  const handleImageError = (event, steamHashName) => {
    // 将失败的steam_hash_name添加到404缓存中
    if (steamHashName) {
      image404Cache.value.add(steamHashName)
    }
    
    // 移除错误监听器，防止重复触发
    event.target.onerror = null
    
    // 隐藏图片
    event.target.style.display = 'none'
  }

  return {
    buyStats,
    sellStats,
    inventoryStats,
    componentStats,
    totalInventoryCount,
    totalYyypPrice,
    totalYyypDiff,
    totalBuffPrice,
    totalBuffDiff,
    steamIdList,
    selectedSteamId,
    selectedInventorySteamId,
    selectedComponentSteamId,
    selectedBuySteamId,
    selectedSellSteamId,
    inventoryChartRef,
    componentChartRef,
    buyChartRef,
    sellChartRef,
    inventoryChartMode,
    componentChartMode,
    buyChartMode,
    sellChartMode,
    itemListVisible,
    selectedRange,
    filteredItems,
    displayedItems,
    dialogScrollRef,
    loadingMore,
    hasMoreItems,
    dataSource,
    inventoryChartStats,
    componentChartStats,
    buyChartStats,
    sellChartStats,
    analyticsInventory,
    analyticsComponents,
    analyticsBuy,
    analyticsSell,
    handleDataSourceChange,
    handleInventorySteamIdChange,
    handleComponentSteamIdChange,
    handleBuySteamIdChange,
    handleSellSteamIdChange,
    handleDialogScroll,
    getItemTitle,
    getWeaponImage,
    handleImageError
  }
}
