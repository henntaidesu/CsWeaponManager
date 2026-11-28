import { ref, computed, onBeforeUnmount } from 'vue'
import { ElMessage } from 'element-plus'
import { Grid, Loading, CircleCheck } from '@element-plus/icons-vue'
import axios from 'axios'
import { apiUrls } from '@/config/api.js'

export default function useBuffForm(props, { emit }) {
    const buffTokenLoading = ref(false)
    const buffTokenStatus = ref('')
    const tokenCheckTimer = ref(null)
    const basicCollapse = ref([])
    const appCollapse = ref([])
    const deviceCollapse = ref([])
    const systemCollapse = ref([])
    const displayCollapse = ref([])
    const localeCollapse = ref([])

    // 手机号登录对话框
    const phoneLoginVisible = ref(false)

    // 更新表单数据
    const updateForm = (updates) => {
      emit('update:form', { ...props.form, ...updates })
    }

    // 把后端返回的 snake_case 令牌数据写进表单字段（抓包轮询与手机登录共用）
    const applyBuffData = (data) => {
      updateForm({
        cookie: data.cookie,
        steamID: data.steamid || data.steamID,
        buffAppVersion: data.app_version,
        buffAppVersionCode: data.app_version_code,
        buffChannel: data.channel,
        buffUserAgent: data.user_agent,
        buffDeviceId: data.device_id,
        buffDeviceIdWeak: data.device_id_weak,
        buffDevicename: data.devicename,
        buffBrand: data.brand,
        buffManufacturer: data.manufacturer,
        buffModel: data.model,
        buffProduct: data.product,
        buffBuildFingerprint: data.build_fingerprint,
        buffSeed: data.seed,
        buffSystemType: data.system_type,
        buffSystemVersion: data.system_version,
        buffRom: data.rom,
        buffRomId: data.rom_id,
        buffResolution: data.resolution,
        buffScreenDensity: data.screen_density,
        buffScreenSize: data.screen_size,
        buffNetwork: data.network,
        buffTimestamp: data.timestamp,
        buffTimezone: data.timezone,
        buffTimezoneOffset: data.timezone_offset,
        buffTimezoneOffsetDst: data.timezone_offset_dst,
        buffLocale: data.locale,
        buffLocaleSupported: data.locale_supported
      })
    }

    // 编辑已有数据源时，把表单里现有的设备信息（snake_case）传给登录弹窗复用
    const phoneLoginDevice = computed(() => ({
      app_version: props.form.buffAppVersion,
      app_version_code: props.form.buffAppVersionCode,
      brand: props.form.buffBrand,
      build_fingerprint: props.form.buffBuildFingerprint,
      channel: props.form.buffChannel,
      device_id: props.form.buffDeviceId,
      device_id_weak: props.form.buffDeviceIdWeak,
      manufacturer: props.form.buffManufacturer,
      model: props.form.buffModel,
      network: props.form.buffNetwork,
      product: props.form.buffProduct,
      resolution: props.form.buffResolution,
      rom: props.form.buffRom,
      rom_id: props.form.buffRomId,
      screen_density: props.form.buffScreenDensity,
      screen_size: props.form.buffScreenSize,
      seed: props.form.buffSeed,
      system_type: props.form.buffSystemType,
      system_version: props.form.buffSystemVersion,
      timezone: props.form.buffTimezone,
      timezone_offset: props.form.buffTimezoneOffset,
      timezone_offset_dst: props.form.buffTimezoneOffsetDst,
      user_agent: props.form.buffUserAgent,
      locale: props.form.buffLocale,
      locale_supported: props.form.buffLocaleSupported,
      devicename: props.form.buffDevicename
    }))

    // 手机登录成功：填表并触发自动保存
    const onPhoneLoginSuccess = (data) => {
      applyBuffData(data)
      buffTokenStatus.value = 'success'
      emit('token-success')
    }

    // 更新代理地址
    const updateProxyAddress = (address) => {
      emit('update:proxyAddress', address)
    }

    // 开始BUFF令牌收集
    const startBuffTokenCollection = async () => {
      try {
        buffTokenLoading.value = true
        buffTokenStatus.value = 'waiting'
        
        const url = apiUrls.getAppTokenStartBuff()
        const response = await axios.post(url)
        
        if (response.data.code === 200) {
          if (response.data.data && response.data.data.proxy_address) {
            updateProxyAddress(response.data.data.proxy_address)
          }
          ElMessage.success('BUFF代理服务器已启动，请在手机上配置代理')
          if (response.data.data?.proxy_address) {
            ElMessage.info({
              message: `代理地址: ${response.data.data.proxy_address}`,
              duration: 5000
            })
          }
          
          startBuffTokenPolling()
        } else {
          ElMessage.error(response.data.msg || '启动BUFF代理失败')
          buffTokenLoading.value = false
          buffTokenStatus.value = 'failed'
        }
      } catch (error) {
        ElMessage.error('启动BUFF代理失败: ' + (error.message || '网络错误'))
        buffTokenLoading.value = false
        buffTokenStatus.value = 'failed'
      }
    }

    // 开始轮询获取令牌数据
    const startBuffTokenPolling = () => {
      if (tokenCheckTimer.value) {
        clearInterval(tokenCheckTimer.value)
      }
      
      tokenCheckTimer.value = setInterval(async () => {
        try {
          const url = apiUrls.getAppTokenGetBuffData()
          const response = await axios.get(url)
          
          if (response.data.code === 200) {
            const data = response.data.data

            applyBuffData(data)

            ElMessage.success('BUFF Token 获取成功!')
            buffTokenStatus.value = 'success'
            buffTokenLoading.value = false

            if (tokenCheckTimer.value) {
              clearInterval(tokenCheckTimer.value)
              tokenCheckTimer.value = null
            }

            stopBuffTokenCollection()

            // 发射令牌获取成功事件，触发自动保存
            emit('token-success')
          }
        } catch (error) {
          // 获取令牌数据失败时静默处理或由调用方提示
        }
      }, 3000)
    }

    // 停止令牌收集
    const stopBuffTokenCollection = async () => {
      try {
        await axios.post(apiUrls.getAppTokenStopBuff())
      } catch (error) {
        // 停止代理服务器失败时静默处理
      }
    }

    // 清理方法 - 用于对话框关闭时调用
    const cleanup = async () => {
      // 清除轮询定时器
      if (tokenCheckTimer.value) {
        clearInterval(tokenCheckTimer.value)
        tokenCheckTimer.value = null
      }

      // 停止SSL代理服务
      await stopBuffTokenCollection()

      // 重置状态
      buffTokenLoading.value = false
      buffTokenStatus.value = ''
    }

    onBeforeUnmount(() => {
      cleanup()
    })

    return {
      Grid,
      Loading,
      CircleCheck,
      buffTokenLoading,
      buffTokenStatus,
      basicCollapse,
      appCollapse,
      deviceCollapse,
      systemCollapse,
      displayCollapse,
      localeCollapse,
      startBuffTokenCollection,
      cleanup,
      phoneLoginVisible,
      phoneLoginDevice,
      onPhoneLoginSuccess
    }
  }
