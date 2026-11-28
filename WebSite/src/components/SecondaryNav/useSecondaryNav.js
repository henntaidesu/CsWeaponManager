import { ref, inject } from 'vue'
import { useRouter, useRoute } from 'vue-router'

// 所有二级导航共用一个收起状态，切换页面时保持一致
const STORAGE_KEY = 'cswm_sub_nav_collapsed'

export function useSecondaryNav() {
  const router = useRouter()
  const route = useRoute()

  const collapsed = ref(localStorage.getItem(STORAGE_KEY) === 'true')
  // 一级导航收起状态由 Layout provide
  const mainCollapsed = inject('mainSidebarCollapsed', ref(false))

  const toggle = () => {
    collapsed.value = !collapsed.value
    localStorage.setItem(STORAGE_KEY, String(collapsed.value))
  }

  const isActive = (item) => route.name === item.name

  const navigateTo = (path) => {
    router.push(path)
  }

  return {
    collapsed,
    mainCollapsed,
    toggle,
    isActive,
    navigateTo
  }
}
