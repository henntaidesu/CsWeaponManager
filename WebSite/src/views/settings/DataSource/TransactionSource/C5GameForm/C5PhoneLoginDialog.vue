<template>
  <el-dialog
    :model-value="modelValue"
    title="C5 手机号登录"
    width="420px"
    @update:model-value="$emit('update:modelValue', $event)"
    @closed="reset"
  >
    <el-form label-width="76px" @submit.prevent>
      <el-form-item label="手机号">
        <el-input v-model="phone" placeholder="请输入 C5 登录手机号" :disabled="step !== 'phone'" clearable />
      </el-form-item>

      <!-- 滑块验证（服务器要求过阿里云人机校验后才发短信） -->
      <el-form-item v-show="step === 'captcha'" label="人机验证">
        <div style="width: 100%;">
          <div id="c5-captcha-element"></div>
          <div style="color: var(--text-secondary); font-size: 12px; margin-top: 6px;">完成滑块后自动发送验证码</div>
        </div>
      </el-form-item>

      <el-form-item v-if="step === 'code'" label="验证码">
        <div style="display: flex; gap: 8px; width: 100%;">
          <el-input v-model="code" placeholder="短信验证码" clearable />
          <el-button :disabled="countdown > 0" @click="getCode">
            {{ countdown > 0 ? countdown + 's' : '重新发送' }}
          </el-button>
        </div>
      </el-form-item>
    </el-form>

    <template #footer>
      <el-button @click="$emit('update:modelValue', false)">取消</el-button>
      <el-button v-if="step !== 'code'" type="primary" :loading="sending" @click="getCode">获取验证码</el-button>
      <el-button v-else type="primary" :loading="logging" @click="submitLogin">登录</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { ref } from 'vue'
import { ElMessage } from 'element-plus'
import axios from 'axios'
import { apiUrls } from '@/config/api.js'

const props = defineProps({ modelValue: Boolean })
const emit = defineEmits(['update:modelValue', 'success'])

const phone = ref('')
const code = ref('')
const step = ref('phone')          // phone -> captcha -> code
const sending = ref(false)
const logging = ref(false)
const countdown = ref(0)
let captchaInstance = null
let countdownTimer = null

const ALIYUN_JS = 'https://o.alicdn.com/captcha-frontend/aliyunCaptcha/AliyunCaptcha.js'

const loadAliyunScript = () => new Promise((resolve, reject) => {
  if (window.initAliyunCaptcha) return resolve()
  const s = document.createElement('script')
  s.src = ALIYUN_JS
  s.onload = () => resolve()
  s.onerror = () => reject(new Error('验证码脚本加载失败，请检查网络'))
  document.head.appendChild(s)
})

const startCountdown = () => {
  countdown.value = 60
  clearInterval(countdownTimer)
  countdownTimer = setInterval(() => {
    if (--countdown.value <= 0) clearInterval(countdownTimer)
  }, 1000)
}

const getCode = async () => {
  if (!/^\d{6,15}$/.test(phone.value.trim())) {
    ElMessage.warning('请输入正确的手机号')
    return
  }
  sending.value = true
  try {
    const { data } = await axios.post(apiUrls.c5gameLoginSendCode(), { phone: phone.value.trim() })
    if (!data.success) {
      ElMessage.error(data.message || '发送失败')
      return
    }
    if (data.need_captcha) {
      step.value = 'captcha'
      await renderCaptcha(data.captcha)
    } else {
      step.value = 'code'
      startCountdown()
      ElMessage.success('验证码已发送')
    }
  } catch (e) {
    ElMessage.error('发送验证码失败: ' + (e.response?.data?.message || e.message))
  } finally {
    sending.value = false
  }
}

const renderCaptcha = async (cfg) => {
  await loadAliyunScript()
  if (captchaInstance) {
    try { captchaInstance.destroyCaptcha?.() } catch { /* ignore */ }
    captchaInstance = null
  }
  // 与 C5 App 内嵌的阿里云验证码2.0同一套配置
  window.initAliyunCaptcha({
    SceneId: cfg.sceneId,
    prefix: cfg.prefix,
    mode: 'embed',
    element: '#c5-captcha-element',
    button: '#c5-captcha-element',
    getInstance: (instance) => { captchaInstance = instance },
    success: onCaptchaSuccess,
    fail: () => ElMessage.warning('验证未通过，请重试'),
    slideStyle: { width: 320, height: 40 },
    language: 'cn',
    region: cfg.region || 'cn',
  })
}

const onCaptchaSuccess = async (captchaVerifyParam) => {
  try {
    const { data } = await axios.post(apiUrls.c5gameLoginVerifyCaptcha(), {
      phone: phone.value.trim(),
      captchaVerifyParam,
    })
    if (data.success && data.sent) {
      step.value = 'code'
      startCountdown()
      ElMessage.success('验证码已发送')
    } else {
      ElMessage.error(data.message || '滑块校验失败')
    }
  } catch (e) {
    ElMessage.error('滑块校验失败: ' + (e.response?.data?.message || e.message))
  }
}

const submitLogin = async () => {
  if (!code.value.trim()) {
    ElMessage.warning('请输入验证码')
    return
  }
  logging.value = true
  try {
    const { data } = await axios.post(apiUrls.c5gameLoginSubmit(), {
      phone: phone.value.trim(),
      code: code.value.trim(),
    })
    if (data.success) {
      ElMessage.success('登录成功')
      emit('success', data.data)
      emit('update:modelValue', false)
    } else {
      ElMessage.error(data.message || '登录失败')
    }
  } catch (e) {
    ElMessage.error('登录失败: ' + (e.response?.data?.message || e.message))
  } finally {
    logging.value = false
  }
}

const reset = () => {
  phone.value = ''
  code.value = ''
  step.value = 'phone'
  countdown.value = 0
  clearInterval(countdownTimer)
  if (captchaInstance) {
    try { captchaInstance.destroyCaptcha?.() } catch { /* ignore */ }
    captchaInstance = null
  }
}
</script>
