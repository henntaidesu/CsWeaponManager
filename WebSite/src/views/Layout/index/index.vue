<template>
  <div class="container" @click="handleContainerClick">
    <aside class="sidebar" :class="{ collapsed: isCollapsed }" @click.stop="handleSidebarClick">
      <div class="sidebar-header">
        <!-- 标题前缀固定不动，后半段在收起时被裁剪并淡出 -->
        <h1 class="sidebar-title">CS<span class="title-rest">WM</span></h1>
      </div>
      <ul>
        <li
          v-for="item in menuItems"
          :key="item.path"
          :class="{ active: isMenuItemActive(item.path), disabled: item.disabled }"
          @click.stop="item.disabled ? null : handleMenuClick(item.path)"
          :title="isCollapsed ? item.title : ''"
        >
          <img :src="item.icon" :alt="item.title" class="menu-icon">
          <span class="menu-text">{{ item.title }}</span>
        </li>
      </ul>

      <!-- 空白填充区域,用于捕获点击事件 -->
      <div class="sidebar-spacer"></div>

      <!-- 用户信息和退出按钮 -->
      <div class="sidebar-footer" v-if="isLoggedIn" @click.stop>
        <div class="user-info">
          <button @click.stop="handleLogout" class="logout-btn-icon" title="退出登录"></button>
          <span class="username">{{ username }}</span>
        </div>
      </div>
    </aside>

    <main class="main-content">
      <router-view />
    </main>
  </div>
</template>

<script>
import { useLayout } from './useLayout.js'

export default {
  name: 'Layout',
  setup() {
    return useLayout()
  }
}
</script>

<style scoped src="./styles.css"></style>
