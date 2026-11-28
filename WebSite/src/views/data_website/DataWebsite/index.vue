<template>
  <SecondaryNav :items="navItems" accent="blue">
    <router-view />
  </SecondaryNav>
</template>

<script setup>
import { TrendCharts, Search } from '@element-plus/icons-vue'
import SecondaryNav from '@/components/SecondaryNav/index.vue'

const navItems = [
  { name: 'MarketOverview', path: '/data-website/market-overview', title: '市场大盘', icon: TrendCharts },
  { name: 'DataWebsiteItemSearch', path: '/data-website/item-search', title: '饰品搜索', icon: Search }
]
</script>
