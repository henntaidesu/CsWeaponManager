import { createRouter, createWebHistory } from 'vue-router'
import Layout from '@/views/Layout/index/index.vue'
const Home = () => import('@/views/Home/index.vue')
const ItemSearch = () => import('@/views/ItemSearch/index/index.vue')
const Buy = () => import('@/views/Buy/index.vue')
const Sell = () => import('@/views/Sell/index/index.vue')
const Pnl = () => import('@/views/Pnl/index/index.vue')
const OnSaleContainer = () => import('@/views/on_sale/OnSaleContainer/index.vue')
const Rental = () => import('@/views/Rental/index/index.vue')
const Lent = () => import('@/views/Lent/index/index.vue')
const Inventory = () => import('@/views/Inventory/index/index.vue')
const StockComponents = () => import('@/views/StockComponents/index/index.vue')
const Settings = () => import('@/views/settings/index/index.vue')
const DataSpider = () => import('@/views/data_spider/DataSpider/index.vue')
const Login = () => import('@/views/Login/index/index.vue')
import axios from 'axios'
import { apiUrls } from '@/config/api'

const routes = [
  {
    path: '/login',
    name: 'Login',
    component: Login,
    meta: { title: '登录', requiresAuth: false }
  },
  {
    path: '/',
    component: Layout,
    redirect: '/home',
    children: [
      {
        path: '/home',
        name: 'Home',
        component: Home,
        meta: { title: '主页' }
      },
      {
        path: '/item-search',
        name: 'ItemSearch',
        component: ItemSearch,
        meta: { title: '饰品搜索' }
      },
      {
        path: '/buy',
        name: 'Buy',
        component: Buy,
        meta: { title: '已购入' }
      },
      {
        path: '/sell',
        name: 'Sell',
        component: Sell,
        meta: { title: '已出售' }
      },
      {
        path: '/pnl',
        name: 'Pnl',
        component: Pnl,
        meta: { title: '盈亏统计' }
      },
      {
        path: '/on-sale',
        name: 'OnSale',
        component: OnSaleContainer,
        meta: { title: '正在出售' },
        redirect: '/on-sale/yyyp',
        children: [
          {
            path: 'yyyp',
            redirect: () => {
              const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('yyyp_selected_trade_type') : null
              const valid = saved && /^(sale|lease|sublease|presale|transfer|purchase_request|offer|favorite|rented_out|instant)$/.test(saved)
              return '/on-sale/yyyp/' + (valid ? saved : 'sale')
            }
          },
          {
            path: 'yyyp/:subType',
            name: 'OnSaleYYYP',
            component: () => import('@/views/on_sale/OnSaleYYYP/index.vue'),
            meta: { title: '悠悠有品' }
          },
          {
            path: 'buff',
            redirect: () => {
              const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('buff_selected_trade_type') : null
              const valid = saved && /^(sale|offer|purchase_request|favorite|rented_out|lease)$/.test(saved)
              return '/on-sale/buff/' + (valid ? saved : 'sale')
            }
          },
          {
            path: 'buff/:subType',
            name: 'OnSaleBuff',
            component: () => import('@/views/on_sale/OnSaleBuff/index.vue'),
            meta: { title: 'BUFF' }
          },
          {
            path: 'igxe',
            name: 'OnSaleIGXE',
            component: () => import('@/views/on_sale/OnSaleIGXE/index.vue'),
            meta: { title: 'IGXE' }
          },
          {
            path: 'c5',
            name: 'OnSaleC5',
            component: () => import('@/views/on_sale/OnSaleC5/index.vue'),
            meta: { title: 'C5GAME' }
          }
        ]
      },
      {
        path: '/rental',
        name: 'Rental',
        component: Rental,
        meta: { title: '借贷列表' }
      },
      {
        path: '/rent',
        name: 'Lent',
        component: Lent,
        meta: { title: '出租记录' }
      },
      {
        path: '/inventory',
        name: 'Inventory',
        component: Inventory,
        meta: { title: 'Steam库存' }
      },
      {
        path: '/stock-components',
        name: 'StockComponents',
        component: StockComponents,
        meta: { title: '库存组件' }
      },
      {
        path: '/settings',
        name: 'Settings',
        component: Settings,
        meta: { title: '系统设置' },
        redirect: '/settings/data-source',
        children: [
          {
            path: 'data-source',
            name: 'DataSource',
            component: () => import('@/views/settings/DataSource/index.vue'),
            meta: { title: '数据来源' }
          },
          {
            path: 'steam-inventory-history',
            name: 'SteamInventoryHistory',
            component: () => import('@/views/settings/SteamInventoryHistory/index.vue'),
            meta: { title: 'Steam交易历史' }
          },
          {
            path: 'system-settings',
            name: 'SystemSettings',
            component: () => import('@/views/settings/SystemSettings/index.vue'),
            meta: { title: '登录设置' }
          },
          {
            path: 'database-manager',
            name: 'DatabaseManager',
            component: () => import('@/views/settings/DatabaseManager/index.vue'),
            meta: { title: '数据库管理' }
          },
          {
            path: 'yyyp-message-box',
            name: 'MessageBox',
            component: () => import('@/views/settings/yyyp_messagebox/index.vue'),
            meta: { title: '悠悠有品消息' }
          },
          {
            path: 'buff-message-box',
            name: 'BuffMessageBox',
            component: () => import('@/views/settings/buff_messagebox/index.vue'),
            meta: { title: 'BUFF消息' }
          },
          {
            path: 'igxe-message-box',
            name: 'IgxeMessageBox',
            component: () => import('@/views/settings/igxe_messagebox/index.vue'),
            meta: { title: 'IGXE消息' }
          },
          {
            path: 'version-update',
            name: 'VersionUpdate',
            component: () => import('@/views/settings/VersionUpdate/index.vue'),
            meta: { title: '系统更新' }
          },
          {
            path: 'dev-tools',
            name: 'DevTools',
            component: () => import('@/views/settings/DevTool/index.vue'),
            meta: { title: '开荒工具' }
          },
          {
            path: 'sys-message',
            name: 'SysMessage',
            component: () => import('@/views/settings/SysMessage/index.vue'),
            meta: { title: '系统消息' }
          },
          {
            path: 'aes-decrypt',
            name: 'AESDecrypt',
            component: () => import('@/views/settings/AESDecrypt/index.vue'),
            meta: { title: 'AES解密工具' }
          }
        ]
      },
      // 已屏蔽：/data-website 第三方数据页面（仅前端隐藏，代码保留）
      // {
      //   path: '/data-website',
      //   name: 'DataWebsite',
      //   component: DataWebsite,
      //   meta: { title: '第三方数据' },
      //   redirect: '/data-website/market-overview',
      //   children: [
      //     {
      //       path: 'market-overview',
      //       name: 'MarketOverview',
      //       component: () => import('@/views/data_website/MarketOverview/index.vue'),
      //       meta: { title: '市场大盘' }
      //     },
      //     {
      //       path: 'item-search',
      //       name: 'DataWebsiteItemSearch',
      //       component: () => import('@/views/data_website/ItemSearch/index.vue'),
      //       meta: { title: '饰品搜索' }
      //     }
      //   ]
      // },
      {
        path: '/data-spider',
        name: 'DataSpider',
        component: DataSpider,
        meta: { title: '数据挖掘' },
        redirect: '/data-spider/search-rename',
        children: [
          {
            path: 'search-rename',
            name: 'DataSpiderSearchRename',
            component: () => import('@/views/data_spider/SearchWeaponRename/index.vue'),
            meta: { title: '爬取改名' }
          },
          {
            path: 'search-pendant',
            name: 'DataSpiderSearchPendant',
            component: () => import('@/views/data_spider/SearchPendant/index.vue'),
            meta: { title: '爬取挂件' }
          },
          {
            path: 'inventory-mining',
            name: 'DataSpiderInventoryMining',
            component: () => import('@/views/data_spider/InventoryMining/index.vue'),
            meta: { title: '库存挖掘' }
          }
        ]
      }
    ]
  }
]

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes
})

// 检查登录状态（会话由服务端 HttpOnly cookie 维护，这里只问服务端结果）
async function checkLoginStatus() {
  try {
    const response = await axios.get(apiUrls.loginSettings())
    if (response.data.success) {
      return {
        required: response.data.data.enableLogin || false,
        sessionValid: response.data.data.sessionValid || false
      }
    }
    return { required: false, sessionValid: false }
  } catch (error) {
    console.error('检查登录状态失败:', error)
    // 401 说明服务端要求登录
    return { required: error.response?.status === 401, sessionValid: false }
  }
}

function clearLocalLoginState() {
  authVerified = false
  localStorage.removeItem('isLoggedIn')
  localStorage.removeItem('username')
  localStorage.removeItem('loginTime')
}

// 本次页面加载内是否已通过登录检查（刷新页面、退出登录或收到 401 时重置）
let authVerified = false

// 全局路由守卫
router.beforeEach(async (to, from, next) => {
  // 如果是登录页面，直接通过
  if (to.path === '/login') {
    authVerified = false
    next()
    return
  }

  // 已确认过登录状态的会话内跳转不再请求服务端：会话中途失效时接口会返回 401，由下方拦截器跳回登录页
  if (authVerified) {
    next()
    return
  }

  const { required, sessionValid } = await checkLoginStatus()

  if (!required || sessionValid) {
    authVerified = true
    next()
    return
  }

  // 需要登录但服务端会话无效（未登录 / 已过期 / 密码已修改）
  clearLocalLoginState()
  next('/login')
})

// 接口返回 401（会话失效）时回到登录页
axios.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && router.currentRoute.value.path !== '/login') {
      clearLocalLoginState()
      router.push('/login')
    }
    return Promise.reject(error)
  }
)

export default router