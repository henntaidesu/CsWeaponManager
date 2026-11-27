import { ref, onBeforeUnmount } from 'vue'
import { ElMessage } from 'element-plus'
import { Grid, Loading, CircleCheck } from '@element-plus/icons-vue'
import axios from 'axios'
import { apiUrls } from '@/config/api.js'
import { runGeetest4 } from '@/utils/geetest4.js'

export default function useIGXEForm(props, { emit }) {
    const igxeTokenLoading = ref(false)
    const igxeTokenStatus = ref('')
    const tokenCheckTimer = ref(null)
    const basicCollapse = ref([])
    const appCollapse = ref([])

    // 手机号登录状态
    const loginPhone = ref('')
    const loginCode = ref('')
    const loginDevice = ref(null)  // 本次登录使用的设备标识，发码与登录必须一致
    const sendingCode = ref(false)
    const loggingIn = ref(false)
    const loginStatus = ref('')
    const codeCountdown = ref(0)
    let countdownTimer = null

    // 更新表单数据
    const updateForm = (updates) => {
      emit('update:form', { ...props.form, ...updates })
    }

    // 登录 / 抓包成功后统一写回表单
    const applyTokenData = (data) => {
      updateForm({
        igxeToken: data.token,
        steamID: data.steam_uid,  // 后端返回的是 steam_uid
        igxeVersions: data.versions,
        igxeServerVersion: data.server_version,
        igxeClientType: data.client_type,
        igxeChannel: data.channel,
        igxeTheme: data.theme,
        igxeDeviceInfo: data.device_info,
        igxeUserAgent: data.user_agent
      })
    }

    const startCountdown = () => {
      codeCountdown.value = 60
      clearInterval(countdownTimer)
      countdownTimer = setInterval(() => {
        codeCountdown.value -= 1
        if (codeCountdown.value <= 0) clearInterval(countdownTimer)
      }, 1000)
    }

    // 获取验证码：取极验配置 → 用户完成极验 → 请求 IGXE 发短信
    const sendLoginCode = async () => {
      const phone = loginPhone.value.trim()
      if (!/^\d{11}$/.test(phone)) {
        ElMessage.warning('请输入 11 位手机号')
        return
      }
      sendingCode.value = true
      try {
        // 编辑已有账号时沿用原设备标识，避免同一账号频繁换设备触发风控
        const configRes = await axios.post(apiUrls.igxeLoginConfig(), {
          device_info: props.form.igxeDeviceInfo || '',
          user_agent: props.form.igxeUserAgent || ''
        })
        if (configRes.data.code !== 200) {
          ElMessage.error(configRes.data.msg || '获取登录配置失败')
          return
        }
        loginDevice.value = configRes.data.data.device

        const captcha = await runGeetest4(configRes.data.data.captcha_id)

        const sendRes = await axios.post(apiUrls.igxeLoginSendCode(), {
          phone,
          captcha,
          device: loginDevice.value
        })
        if (sendRes.data.code === 200) {
          ElMessage.success(sendRes.data.msg || '验证码已发送')
          startCountdown()
        } else {
          ElMessage.error(sendRes.data.msg || '发送验证码失败')
        }
      } catch (error) {
        ElMessage.warning(error.message || '发送验证码失败')
      } finally {
        sendingCode.value = false
      }
    }

    const loginWithCode = async () => {
      if (!loginDevice.value) {
        ElMessage.warning('请先获取验证码')
        return
      }
      if (!/^\d{4,6}$/.test(loginCode.value.trim())) {
        ElMessage.warning('请输入短信验证码')
        return
      }
      loggingIn.value = true
      try {
        const res = await axios.post(apiUrls.igxeLogin(), {
          phone: loginPhone.value.trim(),
          code: loginCode.value.trim(),
          device: loginDevice.value
        })
        if (res.data.code === 200) {
          applyTokenData(res.data.data)
          loginStatus.value = 'success'
          ElMessage.success('IGXE 登录成功')
          emit('token-success')
        } else {
          ElMessage.error(res.data.msg || '登录失败')
        }
      } catch (error) {
        ElMessage.error('登录失败: ' + (error.message || '网络错误'))
      } finally {
        loggingIn.value = false
      }
    }

    // 更新代理地址
    const updateProxyAddress = (address) => {
      emit('update:proxyAddress', address)
    }

    // 开始IGXE令牌收集
    const startIgxeTokenCollection = async () => {
      try {
        igxeTokenLoading.value = true
        igxeTokenStatus.value = 'waiting'

        const url = apiUrls.getAppTokenStartIgxe()
        const response = await axios.post(url)

        if (response.data.code === 200) {
          if (response.data.data && response.data.data.proxy_address) {
            updateProxyAddress(response.data.data.proxy_address)
          }
          ElMessage.success('IGXE代理服务器已启动，请在手机上配置代理')
          if (response.data.data?.proxy_address) {
            ElMessage.info({
              message: `代理地址: ${response.data.data.proxy_address}`,
              duration: 5000
            })
          }

          startIgxeTokenPolling()
        } else {
          ElMessage.error(response.data.msg || '启动IGXE代理失败')
          igxeTokenLoading.value = false
          igxeTokenStatus.value = 'failed'
        }
      } catch (error) {
        ElMessage.error('启动IGXE代理失败: ' + (error.message || '网络错误'))
        igxeTokenLoading.value = false
        igxeTokenStatus.value = 'failed'
      }
    }

    // 开始轮询获取令牌数据
    const startIgxeTokenPolling = () => {
      if (tokenCheckTimer.value) {
        clearInterval(tokenCheckTimer.value)
      }

      tokenCheckTimer.value = setInterval(async () => {
        try {
          const url = apiUrls.getAppTokenGetIgxeData()
          const response = await axios.get(url)

          if (response.data.code === 200) {
            applyTokenData(response.data.data)

            ElMessage.success('IGXE Token 获取成功!')
            igxeTokenStatus.value = 'success'
            igxeTokenLoading.value = false

            if (tokenCheckTimer.value) {
              clearInterval(tokenCheckTimer.value)
              tokenCheckTimer.value = null
            }

            stopIgxeTokenCollection()

            // 发射令牌获取成功事件，触发自动保存
            emit('token-success')
          }
        } catch (error) {
          // 获取令牌数据失败时静默处理或由调用方提示
        }
      }, 3000)
    }

    // 停止令牌收集
    const stopIgxeTokenCollection = async () => {
      try {
        await axios.post(apiUrls.getAppTokenStopIgxe())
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
      await stopIgxeTokenCollection()

      // 重置状态
      igxeTokenLoading.value = false
      igxeTokenStatus.value = ''
      clearInterval(countdownTimer)
      codeCountdown.value = 0
      loginCode.value = ''
      loginDevice.value = null
      loginStatus.value = ''
    }

    onBeforeUnmount(() => {
      cleanup()
    })

    return {
      Grid,
      Loading,
      CircleCheck,
      igxeTokenLoading,
      igxeTokenStatus,
      basicCollapse,
      appCollapse,
      startIgxeTokenCollection,
      loginPhone,
      loginCode,
      sendingCode,
      loggingIn,
      loginStatus,
      codeCountdown,
      sendLoginCode,
      loginWithCode,
      cleanup
    }
  }
