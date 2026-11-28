<template>
  <div
    class="sub-nav-layout"
    :class="{ 'sub-collapsed': collapsed, 'main-collapsed': mainCollapsed }"
    :style="{ '--sub-nav-accent': `var(--accent-${accent})` }"
  >
    <!-- 二级导航：收起时只保留图标列，图标位置不变 -->
    <aside class="sub-nav">
      <div class="sub-nav-header"></div>

      <ul class="sub-nav-list">
        <li
          v-for="item in items"
          :key="item.path"
          :class="{ active: isActive(item) }"
          :title="collapsed ? item.title : ''"
          @click="navigateTo(item.path)"
        >
          <img v-if="item.img" :src="item.img" :alt="item.title" class="sub-nav-icon" />
          <el-icon v-else :size="18" class="sub-nav-icon">
            <component :is="item.icon" />
          </el-icon>
          <span class="sub-nav-text">{{ item.title }}</span>
        </li>
      </ul>

      <div class="sub-nav-toggle" :title="collapsed ? '展开' : '收起'" @click="toggle">
        <el-icon :size="18" class="sub-nav-icon">
          <ArrowRight v-if="collapsed" />
          <ArrowLeft v-else />
        </el-icon>
        <span class="sub-nav-text">收起</span>
      </div>
    </aside>

    <div class="sub-nav-content">
      <slot />
    </div>
  </div>
</template>

<script setup>
import { ArrowLeft, ArrowRight } from '@element-plus/icons-vue'
import { useSecondaryNav } from './useSecondaryNav.js'

defineProps({
  // [{ name: 路由名, path, title, icon: 图标组件 | img: 图片地址 }]
  items: { type: Array, required: true },
  // 选中项颜色：green / blue
  accent: { type: String, default: 'green' }
})

const { collapsed, mainCollapsed, toggle, isActive, navigateTo } = useSecondaryNav()
</script>

<style scoped src="./styles.css"></style>
