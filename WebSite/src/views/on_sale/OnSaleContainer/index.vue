<template>
  <SecondaryNav :items="navItems" accent="green">
    <router-view />
  </SecondaryNav>
</template>

<script setup>
import { ShoppingCart, ShoppingBag, Shop } from '@element-plus/icons-vue'
import SecondaryNav from '@/components/SecondaryNav/index.vue'

const navItems = [
  { name: 'OnSaleYYYP', path: '/on-sale/yyyp', title: '悠悠有品', icon: ShoppingCart },
  { name: 'OnSaleBuff', path: '/on-sale/buff', title: 'BUFF', icon: ShoppingBag },
  { name: 'OnSaleIGXE', path: '/on-sale/igxe', title: 'IGXE', icon: Shop },
  { name: 'OnSaleC5', path: '/on-sale/c5', title: 'C5GAME', icon: Shop }
]
</script>
