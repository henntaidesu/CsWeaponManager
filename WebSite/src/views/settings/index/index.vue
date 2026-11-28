<template>
  <SecondaryNav :items="navItems" accent="green">
    <router-view />
  </SecondaryNav>
</template>

<script setup>
import { SetUp, Setting, Box, DataBoard, ChatLineRound, Refresh, BellFilled, Lock } from '@element-plus/icons-vue'
import SecondaryNav from '@/components/SecondaryNav/index.vue'

const navItems = [
  { name: 'DataSource', path: '/settings/data-source', title: '数据来源', icon: DataBoard },
  { name: 'SteamInventoryHistory', path: '/settings/steam-inventory-history', title: 'Steam交易历史', icon: Box },
  { name: 'DevTools', path: '/settings/dev-tools', title: '开荒工具', icon: SetUp },
  { name: 'AESDecrypt', path: '/settings/aes-decrypt', title: 'AES解密工具', icon: Lock },
  { name: 'SystemSettings', path: '/settings/system-settings', title: '登录设置', icon: Setting },
  { name: 'DatabaseManager', path: '/settings/database-manager', title: '数据库管理', img: '/icons/database.png' },
  { name: 'MessageBox', path: '/settings/yyyp-message-box', title: '悠悠有品消息', icon: ChatLineRound },
  { name: 'BuffMessageBox', path: '/settings/buff-message-box', title: 'BUFF消息', icon: ChatLineRound },
  { name: 'IgxeMessageBox', path: '/settings/igxe-message-box', title: 'IGXE消息', icon: ChatLineRound },
  { name: 'SysMessage', path: '/settings/sys-message', title: '系统消息', icon: BellFilled },
  { name: 'VersionUpdate', path: '/settings/version-update', title: '系统更新', icon: Refresh }
]
</script>
