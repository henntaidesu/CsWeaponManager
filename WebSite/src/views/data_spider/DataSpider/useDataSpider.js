/**
 * DataSpider组件的业务逻辑
 * 处理二级侧边栏的导航和状态管理
 */
import { ref, onMounted, inject } from 'vue'
import { useRouter } from 'vue-router'

export function useDataSpider() {
  const router = useRouter()
  const sidebarCollapsed = ref(false)
  // 主侧边栏收缩状态由 Layout provide
  const isMainSidebarCollapsed = inject('mainSidebarCollapsed', ref(false))
  const isMounted = ref(false)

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

  onMounted(() => {
    // 立即标记为已挂载，避免首次渲染时的过渡动画
    setTimeout(() => {
      isMounted.value = true
    }, 0)
  })

  return {
    sidebarCollapsed,
    isMainSidebarCollapsed,
    isMounted,
    navigateTo,
    toggleSidebar,
    handleContentClick
  }
}
