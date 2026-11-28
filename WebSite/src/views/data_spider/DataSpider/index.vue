<template>
  <SecondaryNav :items="navItems" accent="blue">
    <router-view />
  </SecondaryNav>
</template>

<script setup>
import { Search, Edit, Medal } from '@element-plus/icons-vue'
import SecondaryNav from '@/components/SecondaryNav/index.vue'

const navItems = [
  { name: 'DataSpiderSearchRename', path: '/data-spider/search-rename', title: '爬取改名', icon: Edit },
  { name: 'DataSpiderSearchPendant', path: '/data-spider/search-pendant', title: '爬取挂件', icon: Medal },
  { name: 'DataSpiderInventoryMining', path: '/data-spider/inventory-mining', title: '库存挖掘', icon: Search }
]
</script>
