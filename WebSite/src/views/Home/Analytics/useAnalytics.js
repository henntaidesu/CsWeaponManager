import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import * as echarts from 'echarts'
import { buffNetPrice } from '@/utils/platformFee.js'

// 首页「投资组合分析」：基于 useHome 已加载的全量库存/组件/购入/出售数据，在前端聚合

const COLORS = {
  buy: '#409eff',
  sell: '#e6a23c',
  profit: '#f56c6c', // 涨（与首页卡片一致：红涨绿跌）
  loss: '#4CAF50',
  cost: '#5470c6',
  market: '#91cc75',
  line: '#d29922'
}
const PALETTE = ['#5470c6', '#91cc75', '#fac858', '#ee6666', '#73c0de', '#3ba272', '#fc8452', '#9a60b4', '#ea7ccc', '#7d8590']

const AXIS_STYLE = {
  axisLine: { lineStyle: { color: '#444' } },
  axisLabel: { color: '#aaa' },
  splitLine: { lineStyle: { color: '#2a2a2a' } }
}
const TOOLTIP_STYLE = {
  backgroundColor: 'rgba(0, 0, 0, 0.85)',
  borderColor: '#333',
  textStyle: { color: '#fff' }
}

const PLATFORM_NAMES = {
  yyyp: '悠悠有品', youpin: '悠悠有品', buff: 'BUFF', steam: 'Steam', csfloat: 'CSFloat',
  c5: 'C5GAME', c5game: 'C5GAME', igxe: 'IGXE', perfectworld: '完美世界', pw: '完美世界'
}

const AGE_BUCKETS = [
  { name: '7天内', max: 7 },
  { name: '7-30天', max: 30 },
  { name: '1-3个月', max: 90 },
  { name: '3-6个月', max: 180 },
  { name: '6-12个月', max: 365 },
  { name: '1年以上', max: Infinity }
]
const FLOAT_ORDER = ['崭新出厂', '略有磨损', '久经沙场', '破损不堪', '战痕累累']

const num = (v) => {
  const n = parseFloat(v)
  return Number.isFinite(n) ? n : 0
}
const fmt = (v, digits = 0) => num(v).toLocaleString('zh-CN', { minimumFractionDigits: digits, maximumFractionDigits: digits })
const parseTime = (s) => {
  if (!s) return null
  // 'YYYY-MM-DD HH:MM:SS'（库内 VARCHAR）优先，其它格式（如 jsonify 的 RFC1123）兜底
  let d = new Date(String(s).replace(' ', 'T'))
  if (isNaN(d.getTime())) d = new Date(s)
  return isNaN(d.getTime()) ? null : d
}
const monthKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
const platformName = (s) => {
  if (!s) return '未知'
  return PLATFORM_NAMES[String(s).toLowerCase()] || s
}
// 持仓估值：优先悠悠有品（已是净价），否则 BUFF 扣费后净价
const marketValue = (item) => {
  const yyyp = num(item.yyyp_price)
  if (yyyp > 0) return yyyp
  const buff = num(item.buff_price)
  return buff > 0 ? buffNetPrice(buff) : 0
}
const itemLabel = (item) => {
  const w = (item.weapon_name || '').trim()
  const n = (item.item_name || '').trim()
  let t = w && n && w !== n ? `${w} | ${n}` : (w || n || item.steam_hash_name || '未知')
  if (item.float_range) t += `（${item.float_range}）`
  return t
}

export function useAnalytics(props) {
  const selectedAccount = ref('all')
  const trendMonths = ref(12)
  const holdingScope = ref('all') // all | inventory | components

  const refs = {
    trend: ref(null),
    category: ref(null),
    topPnl: ref(null),
    platform: ref(null),
    account: ref(null),
    age: ref(null),
    float: ref(null)
  }
  const charts = {}

  const byAccount = (list) => selectedAccount.value === 'all'
    ? (list || [])
    : (list || []).filter(i => i.data_user === selectedAccount.value)

  const holdings = computed(() => {
    const inv = holdingScope.value === 'components' ? [] : byAccount(props.inventory)
    const comp = holdingScope.value === 'inventory' ? [] : byAccount(props.componentItems)
    return [...inv, ...comp]
  })
  const buys = computed(() => byAccount(props.buy))
  const sells = computed(() => byAccount(props.sell))

  // ========== KPI ==========
  const kpi = computed(() => {
    let cost = 0, market = 0, valued = 0, gainers = 0, losers = 0
    holdings.value.forEach(i => {
      const c = num(i.buy_price)
      const m = marketValue(i)
      if (c > 0 && m > 0) {
        cost += c
        market += m
        valued++
        if (m > c) gainers++
        else if (m < c) losers++
      }
    })
    const now = Date.now()
    const in30 = (i) => {
      const d = parseTime(i.order_time)
      return d && now - d.getTime() <= 30 * 86400000
    }
    const buy30 = buys.value.filter(in30)
    const sell30 = sells.value.filter(in30)
    const sum = (arr, k) => arr.reduce((s, i) => s + num(i[k]), 0)
    const pnl = market - cost
    return {
      holdingCount: holdings.value.length,
      valuedCount: valued,
      cost,
      market,
      pnl,
      pnlRate: cost > 0 ? (pnl / cost) * 100 : 0,
      winRate: valued > 0 ? (gainers / valued) * 100 : 0,
      gainers,
      losers,
      buy30Count: buy30.length,
      buy30Amount: sum(buy30, 'buy_price'),
      sell30Count: sell30.length,
      sell30Amount: sum(sell30, 'sell_price'),
      totalBuy: sum(buys.value, 'buy_price'),
      totalSell: sum(sells.value, 'sell_price')
    }
  })

  // ========== 图表 option 构造 ==========
  const trendOption = () => {
    const now = new Date()
    const months = []
    for (let k = trendMonths.value - 1; k >= 0; k--) {
      months.push(monthKey(new Date(now.getFullYear(), now.getMonth() - k, 1)))
    }
    const agg = Object.fromEntries(months.map(m => [m, { buy: 0, sell: 0, buyN: 0, sellN: 0 }]))
    buys.value.forEach(i => {
      const d = parseTime(i.order_time)
      const a = d && agg[monthKey(d)]
      if (a) { a.buy += num(i.buy_price); a.buyN++ }
    })
    sells.value.forEach(i => {
      const d = parseTime(i.order_time)
      const a = d && agg[monthKey(d)]
      if (a) { a.sell += num(i.sell_price); a.sellN++ }
    })
    return {
      tooltip: {
        trigger: 'axis', ...TOOLTIP_STYLE,
        formatter: (ps) => {
          const a = agg[ps[0].axisValue]
          return `${ps[0].axisValue}<br/>
            购入：${a.buyN} 件 ¥${fmt(a.buy, 2)}<br/>
            出售：${a.sellN} 件 ¥${fmt(a.sell, 2)}<br/>
            净现金流：¥${fmt(a.sell - a.buy, 2)}`
        }
      },
      legend: { data: ['购入金额', '出售金额', '净现金流'], textStyle: { color: '#ccc' }, top: 0 },
      grid: { left: 60, right: 20, top: 36, bottom: 30 },
      xAxis: { type: 'category', data: months, ...AXIS_STYLE },
      yAxis: { type: 'value', ...AXIS_STYLE, axisLabel: { color: '#aaa', formatter: v => `¥${fmt(v)}` } },
      series: [
        { name: '购入金额', type: 'bar', data: months.map(m => +agg[m].buy.toFixed(2)), itemStyle: { color: COLORS.buy, borderRadius: [4, 4, 0, 0] }, barMaxWidth: 26 },
        { name: '出售金额', type: 'bar', data: months.map(m => +agg[m].sell.toFixed(2)), itemStyle: { color: COLORS.sell, borderRadius: [4, 4, 0, 0] }, barMaxWidth: 26 },
        { name: '净现金流', type: 'line', smooth: false, symbolSize: 6, data: months.map(m => +(agg[m].sell - agg[m].buy).toFixed(2)), itemStyle: { color: COLORS.line }, lineStyle: { width: 2 } }
      ]
    }
  }

  const categoryOption = () => {
    const agg = {}
    holdings.value.forEach(i => {
      const k = i.weapon_type || '其他'
      if (!agg[k]) agg[k] = { cost: 0, market: 0, count: 0 }
      agg[k].cost += num(i.buy_price)
      agg[k].market += marketValue(i)
      agg[k].count++
    })
    const rows = Object.entries(agg).sort((a, b) => b[1].cost - a[1].cost).slice(0, 10).reverse()
    return {
      tooltip: {
        trigger: 'axis', axisPointer: { type: 'shadow' }, ...TOOLTIP_STYLE,
        formatter: (ps) => {
          const a = agg[ps[0].axisValue]
          const diff = a.market - a.cost
          return `${ps[0].axisValue}（${a.count} 件）<br/>
            成本：¥${fmt(a.cost, 2)}<br/>
            市值：¥${fmt(a.market, 2)}<br/>
            浮动：${diff >= 0 ? '+' : ''}¥${fmt(diff, 2)}${a.cost > 0 ? `（${(diff / a.cost * 100).toFixed(1)}%）` : ''}`
        }
      },
      legend: { data: ['持仓成本', '当前市值'], textStyle: { color: '#ccc' }, top: 0 },
      grid: { left: 90, right: 20, top: 30, bottom: 20 },
      xAxis: { type: 'value', ...AXIS_STYLE, axisLabel: { color: '#aaa', formatter: v => `¥${fmt(v)}` } },
      yAxis: { type: 'category', data: rows.map(r => r[0]), ...AXIS_STYLE },
      series: [
        { name: '持仓成本', type: 'bar', data: rows.map(r => +r[1].cost.toFixed(2)), itemStyle: { color: COLORS.cost, borderRadius: [0, 4, 4, 0] }, barMaxWidth: 14 },
        { name: '当前市值', type: 'bar', data: rows.map(r => +r[1].market.toFixed(2)), itemStyle: { color: COLORS.market, borderRadius: [0, 4, 4, 0] }, barMaxWidth: 14 }
      ]
    }
  }

  const topPnlOption = () => {
    // 同名饰品合并后计算浮动盈亏
    const agg = {}
    holdings.value.forEach(i => {
      const c = num(i.buy_price)
      const m = marketValue(i)
      if (!(c > 0 && m > 0)) return
      const k = i.steam_hash_name || itemLabel(i)
      if (!agg[k]) agg[k] = { label: itemLabel(i), cost: 0, market: 0, count: 0 }
      agg[k].cost += c
      agg[k].market += m
      agg[k].count++
    })
    const list = Object.values(agg).map(a => ({ ...a, pnl: a.market - a.cost }))
    const gain = list.filter(a => a.pnl > 0).sort((a, b) => b.pnl - a.pnl).slice(0, 6)
    const loss = list.filter(a => a.pnl < 0).sort((a, b) => a.pnl - b.pnl).slice(0, 6)
    const rows = [...loss.reverse(), ...gain.reverse()].sort((a, b) => a.pnl - b.pnl)
    return {
      tooltip: {
        trigger: 'axis', axisPointer: { type: 'shadow' }, ...TOOLTIP_STYLE,
        formatter: (ps) => {
          const r = rows[ps[0].dataIndex]
          return `${r.label} × ${r.count}<br/>
            成本：¥${fmt(r.cost, 2)}<br/>
            市值：¥${fmt(r.market, 2)}<br/>
            浮动：${r.pnl >= 0 ? '+' : ''}¥${fmt(r.pnl, 2)}（${(r.pnl / r.cost * 100).toFixed(1)}%）`
        }
      },
      grid: { left: 10, right: 30, top: 10, bottom: 20, containLabel: true },
      xAxis: { type: 'value', ...AXIS_STYLE, axisLabel: { color: '#aaa', formatter: v => `¥${fmt(v)}` } },
      yAxis: {
        type: 'category', data: rows.map(r => r.label), ...AXIS_STYLE,
        axisLabel: { color: '#aaa', width: 150, overflow: 'truncate' }
      },
      series: [{
        type: 'bar',
        barMaxWidth: 16,
        data: rows.map(r => ({
          value: +r.pnl.toFixed(2),
          itemStyle: { color: r.pnl >= 0 ? COLORS.profit : COLORS.loss, borderRadius: r.pnl >= 0 ? [0, 4, 4, 0] : [4, 0, 0, 4] }
        }))
      }]
    }
  }

  const platformOption = () => {
    const agg = {}
    const add = (list, key, priceKey) => list.forEach(i => {
      const p = platformName(i.source)
      if (!agg[p]) agg[p] = { buy: 0, sell: 0, buyN: 0, sellN: 0 }
      agg[p][key] += num(i[priceKey])
      agg[p][key + 'N']++
    })
    add(buys.value, 'buy', 'buy_price')
    add(sells.value, 'sell', 'sell_price')
    const names = Object.keys(agg).sort((a, b) => (agg[b].buy + agg[b].sell) - (agg[a].buy + agg[a].sell))
    return {
      tooltip: {
        trigger: 'axis', axisPointer: { type: 'shadow' }, ...TOOLTIP_STYLE,
        formatter: (ps) => {
          const a = agg[ps[0].axisValue]
          return `${ps[0].axisValue}<br/>
            购入：${a.buyN} 件 ¥${fmt(a.buy, 2)}<br/>
            出售：${a.sellN} 件 ¥${fmt(a.sell, 2)}`
        }
      },
      legend: { data: ['购入', '出售'], textStyle: { color: '#ccc' }, top: 0 },
      grid: { left: 60, right: 20, top: 30, bottom: 30 },
      xAxis: { type: 'category', data: names, ...AXIS_STYLE },
      yAxis: { type: 'value', ...AXIS_STYLE, axisLabel: { color: '#aaa', formatter: v => `¥${fmt(v)}` } },
      series: [
        { name: '购入', type: 'bar', data: names.map(n => +agg[n].buy.toFixed(2)), itemStyle: { color: COLORS.buy, borderRadius: [4, 4, 0, 0] }, barMaxWidth: 30 },
        { name: '出售', type: 'bar', data: names.map(n => +agg[n].sell.toFixed(2)), itemStyle: { color: COLORS.sell, borderRadius: [4, 4, 0, 0] }, barMaxWidth: 30 }
      ]
    }
  }

  const accountOption = () => {
    // 账号分布不受账号筛选影响，始终展示全部账号对比
    const inv = holdingScope.value === 'components' ? [] : (props.inventory || [])
    const comp = holdingScope.value === 'inventory' ? [] : (props.componentItems || [])
    const agg = {}
    ;[...inv, ...comp].forEach(i => {
      const k = i.data_user || '未知'
      if (!agg[k]) agg[k] = { cost: 0, market: 0, count: 0 }
      agg[k].cost += num(i.buy_price)
      agg[k].market += marketValue(i)
      agg[k].count++
    })
    const data = Object.entries(agg)
      .map(([name, a]) => ({ name, value: +a.market.toFixed(2), ...a }))
      .sort((a, b) => b.value - a.value)
    return {
      tooltip: {
        trigger: 'item', ...TOOLTIP_STYLE,
        formatter: (p) => {
          const a = p.data
          return `${a.name}<br/>
            件数：${a.count} 件<br/>
            成本：¥${fmt(a.cost, 2)}<br/>
            市值：¥${fmt(a.market, 2)}（${p.percent}%）`
        }
      },
      legend: { type: 'scroll', orient: 'vertical', right: 10, top: 'center', textStyle: { color: '#ccc' } },
      series: [{
        type: 'pie',
        radius: ['40%', '70%'],
        center: ['38%', '50%'],
        itemStyle: { borderRadius: 8, borderColor: '#1a1a1a', borderWidth: 2 },
        label: { show: false },
        emphasis: { label: { show: true, color: '#fff', fontSize: 13, fontWeight: 'bold', formatter: '{d}%' } },
        color: PALETTE,
        data
      }]
    }
  }

  const ageOption = () => {
    const now = Date.now()
    const agg = AGE_BUCKETS.map(b => ({ ...b, count: 0, cost: 0 }))
    let unknown = 0
    holdings.value.forEach(i => {
      const d = parseTime(i.order_time)
      if (!d) { unknown++; return }
      const days = (now - d.getTime()) / 86400000
      const b = agg.find(x => days <= x.max)
      b.count++
      b.cost += num(i.buy_price)
    })
    return {
      tooltip: {
        trigger: 'axis', axisPointer: { type: 'shadow' }, ...TOOLTIP_STYLE,
        formatter: (ps) => {
          const b = agg[ps[0].dataIndex]
          return `持有 ${b.name}<br/>件数：${b.count} 件<br/>成本：¥${fmt(b.cost, 2)}` +
            (unknown ? `<br/><span style="color:#888">无购入时间：${unknown} 件</span>` : '')
        }
      },
      legend: { data: ['件数', '成本'], textStyle: { color: '#ccc' }, top: 0 },
      grid: { left: 50, right: 60, top: 30, bottom: 30 },
      xAxis: { type: 'category', data: agg.map(b => b.name), ...AXIS_STYLE },
      yAxis: [
        { type: 'value', name: '件', nameTextStyle: { color: '#888' }, ...AXIS_STYLE },
        { type: 'value', ...AXIS_STYLE, splitLine: { show: false }, axisLabel: { color: '#aaa', formatter: v => `¥${fmt(v)}` } }
      ],
      series: [
        { name: '件数', type: 'bar', data: agg.map(b => b.count), itemStyle: { color: '#73c0de', borderRadius: [4, 4, 0, 0] }, barMaxWidth: 30 },
        { name: '成本', type: 'line', yAxisIndex: 1, smooth: false, data: agg.map(b => +b.cost.toFixed(2)), itemStyle: { color: COLORS.line } }
      ]
    }
  }

  const floatOption = () => {
    const agg = {}
    holdings.value.forEach(i => {
      const k = i.float_range || '无磨损'
      if (!agg[k]) agg[k] = { count: 0, cost: 0 }
      agg[k].count++
      agg[k].cost += num(i.buy_price)
    })
    const order = (k) => {
      const idx = FLOAT_ORDER.indexOf(k)
      return idx === -1 ? FLOAT_ORDER.length : idx
    }
    const data = Object.entries(agg)
      .sort((a, b) => order(a[0]) - order(b[0]) || b[1].count - a[1].count)
      .map(([name, a]) => ({ name, value: a.count, cost: a.cost }))
    return {
      tooltip: {
        trigger: 'item', ...TOOLTIP_STYLE,
        formatter: (p) => `${p.name}<br/>件数：${p.value} 件（${p.percent}%）<br/>成本：¥${fmt(p.data.cost, 2)}`
      },
      legend: { type: 'scroll', orient: 'vertical', right: 10, top: 'center', textStyle: { color: '#ccc' } },
      series: [{
        type: 'pie',
        roseType: 'radius',
        radius: ['20%', '70%'],
        center: ['38%', '50%'],
        itemStyle: { borderRadius: 6, borderColor: '#1a1a1a', borderWidth: 2 },
        label: { show: false },
        color: PALETTE,
        data
      }]
    }
  }

  const builders = {
    trend: trendOption,
    category: categoryOption,
    topPnl: topPnlOption,
    platform: platformOption,
    account: accountOption,
    age: ageOption,
    float: floatOption
  }

  const renderAll = async () => {
    await nextTick()
    Object.entries(builders).forEach(([key, build]) => {
      const el = refs[key].value
      if (!el) return
      if (!charts[key]) charts[key] = echarts.init(el)
      charts[key].setOption(build(), true)
    })
  }

  const accountList = computed(() => {
    const set = new Set()
    ;[props.inventory, props.componentItems, props.buy, props.sell].forEach(list =>
      (list || []).forEach(i => i.data_user && set.add(i.data_user)))
    return [...set].sort()
  })

  watch(
    () => [props.inventory, props.componentItems, props.buy, props.sell, selectedAccount.value, trendMonths.value, holdingScope.value],
    renderAll
  )

  const handleResize = () => Object.values(charts).forEach(c => c.resize())
  let resizeObserver = null
  const rootRef = ref(null)

  onMounted(async () => {
    await renderAll()
    if (typeof ResizeObserver !== 'undefined' && rootRef.value) {
      resizeObserver = new ResizeObserver(handleResize)
      resizeObserver.observe(rootRef.value)
    }
    window.addEventListener('resize', handleResize)
  })

  onUnmounted(() => {
    window.removeEventListener('resize', handleResize)
    if (resizeObserver) resizeObserver.disconnect()
    Object.keys(charts).forEach(k => {
      charts[k].dispose()
      delete charts[k]
    })
  })

  return {
    rootRef,
    trendRef: refs.trend,
    categoryRef: refs.category,
    topPnlRef: refs.topPnl,
    platformRef: refs.platform,
    accountRef: refs.account,
    ageRef: refs.age,
    floatRef: refs.float,
    selectedAccount,
    trendMonths,
    holdingScope,
    accountList,
    kpi,
    fmt
  }
}
