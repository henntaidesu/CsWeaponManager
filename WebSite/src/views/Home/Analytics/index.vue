<template>
  <div ref="rootRef" class="analytics-section">
    <div class="analytics-header">
      <h2>投资组合分析</h2>
      <div class="analytics-controls">
        <el-select v-model="selectedAccount" size="small" style="width: 200px;">
          <el-option label="全部账号" value="all" />
          <el-option v-for="a in accountList" :key="a" :label="a" :value="a" />
        </el-select>
        <el-radio-group v-model="holdingScope" size="small">
          <el-radio-button label="all">库存+组件</el-radio-button>
          <el-radio-button label="inventory">仅库存</el-radio-button>
          <el-radio-button label="components">仅组件</el-radio-button>
        </el-radio-group>
      </div>
    </div>

    <!-- KPI 指标 -->
    <div class="kpi-grid">
      <div class="card kpi-card">
        <span class="kpi-label">持仓成本</span>
        <span class="kpi-value">¥{{ fmt(kpi.cost, 2) }}</span>
        <span class="kpi-sub">已估值 {{ kpi.valuedCount }} / {{ kpi.holdingCount }} 件</span>
      </div>
      <div class="card kpi-card">
        <span class="kpi-label">持仓市值</span>
        <span class="kpi-value">¥{{ fmt(kpi.market, 2) }}</span>
        <span class="kpi-sub">悠悠有品净价，缺失时用 BUFF 扣费价</span>
      </div>
      <div class="card kpi-card">
        <span class="kpi-label">浮动盈亏</span>
        <span class="kpi-value" :class="kpi.pnl >= 0 ? 'up' : 'down'">
          {{ kpi.pnl >= 0 ? '+' : '' }}¥{{ fmt(kpi.pnl, 2) }}
        </span>
        <span class="kpi-sub" :class="kpi.pnl >= 0 ? 'up' : 'down'">
          收益率 {{ kpi.pnlRate >= 0 ? '+' : '' }}{{ kpi.pnlRate.toFixed(2) }}%
        </span>
      </div>
      <div class="card kpi-card">
        <span class="kpi-label">盈利持仓占比</span>
        <span class="kpi-value">{{ kpi.winRate.toFixed(1) }}%</span>
        <span class="kpi-sub">盈 {{ kpi.gainers }} 件 · 亏 {{ kpi.losers }} 件</span>
      </div>
      <div class="card kpi-card">
        <span class="kpi-label">近30天购入</span>
        <span class="kpi-value">¥{{ fmt(kpi.buy30Amount, 2) }}</span>
        <span class="kpi-sub">{{ kpi.buy30Count }} 笔</span>
      </div>
      <div class="card kpi-card">
        <span class="kpi-label">近30天出售</span>
        <span class="kpi-value">¥{{ fmt(kpi.sell30Amount, 2) }}</span>
        <span class="kpi-sub">{{ kpi.sell30Count }} 笔</span>
      </div>
    </div>

    <div class="analytics-grid">
      <div class="card analytics-card span-2">
        <div class="analytics-card-header">
          <h3>月度交易趋势</h3>
          <el-radio-group v-model="trendMonths" size="small">
            <el-radio-button :label="6">6个月</el-radio-button>
            <el-radio-button :label="12">12个月</el-radio-button>
            <el-radio-button :label="24">24个月</el-radio-button>
          </el-radio-group>
        </div>
        <div ref="trendRef" class="analytics-chart"></div>
      </div>

      <div class="card analytics-card">
        <div class="analytics-card-header"><h3>品类持仓：成本 vs 市值（Top 10）</h3></div>
        <div ref="categoryRef" class="analytics-chart"></div>
      </div>

      <div class="card analytics-card">
        <div class="analytics-card-header"><h3>浮盈 / 浮亏 Top 饰品</h3></div>
        <div ref="topPnlRef" class="analytics-chart"></div>
      </div>

      <div class="card analytics-card">
        <div class="analytics-card-header"><h3>平台交易分布</h3></div>
        <div ref="platformRef" class="analytics-chart"></div>
      </div>

      <div class="card analytics-card">
        <div class="analytics-card-header"><h3>账号市值分布</h3></div>
        <div ref="accountRef" class="analytics-chart"></div>
      </div>

      <div class="card analytics-card">
        <div class="analytics-card-header"><h3>持仓时长分布</h3></div>
        <div ref="ageRef" class="analytics-chart"></div>
      </div>

      <div class="card analytics-card">
        <div class="analytics-card-header"><h3>磨损等级分布</h3></div>
        <div ref="floatRef" class="analytics-chart"></div>
      </div>
    </div>
  </div>
</template>

<script>
import { useAnalytics } from './useAnalytics.js'

export default {
  name: 'HomeAnalytics',
  props: {
    inventory: { type: Array, default: () => [] },
    componentItems: { type: Array, default: () => [] },
    buy: { type: Array, default: () => [] },
    sell: { type: Array, default: () => [] }
  },
  setup(props) {
    return useAnalytics(props)
  }
}
</script>

<style scoped src="./styles.css"></style>
