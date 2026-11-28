import { ref, inject } from 'vue'
import { useRouter } from 'vue-router'

export function useDataWebsite() {
  const router = useRouter()
  const sidebarCollapsed = ref(false)
  // 主侧边栏收缩状态由 Layout provide
  const isMainSidebarCollapsed = inject('mainSidebarCollapsed', ref(false))

  const navigateTo = (path) => {
    router.push(path)
  }

  const toggleSidebar = () => {
    sidebarCollapsed.value = !sidebarCollapsed.value
  }

  // 点击内容区域时收缩侧边栏
  const handleContentClick = () => {
    if (!sidebarCollapsed.value) {
      sidebarCollapsed.value = true
    }
  }

  return {
    sidebarCollapsed,
    isMainSidebarCollapsed,
    navigateTo,
    toggleSidebar,
    handleContentClick
  }
}
