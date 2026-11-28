<template>
  <el-dialog
    :model-value="modelValue"
    title="手机登录"
    width="440px"
    :close-on-click-modal="false"
    @update:model-value="$emit('update:modelValue', $event)"
    @opened="focusFirst"
    @closed="reset"
  >
    <el-form label-width="72px" @submit.prevent>
      <el-form-item>
        <el-radio-group v-model="mode" class="mode-switch" :disabled="step === 'captcha'" @change="onModeChange">
          <el-radio-button value="sms">验证码登录</el-radio-button>
          <el-radio-button value="pwd">账号密码登录</el-radio-button>
        </el-radio-group>
      </el-form-item>

      <!-- 验证码登录：手机号 + 获取验证码同一行，验证码输入框常驻 -->
      <template v-if="mode === 'sms'">
        <el-form-item label="手机号">
          <div class="inline-row">
            <el-input
              ref="accountRef"
              v-model="account"
              maxlength="11"
              :formatter="digitsOnly"
              :disabled="step === 'captcha'"
              clearable
              @keyup.enter="getCode"
            />
            <el-button
              type="primary"
              plain
              class="code-btn"
              :loading="sending"
              :disabled="countdown > 0 || step === 'captcha' || !account.trim()"
              @click="getCode"
            >
              {{ countdown > 0 ? countdown + 's' : codeSent ? '重新发送' : '获取验证码' }}
            </el-button>
          </div>
        </el-form-item>

        <el-form-item label="验证码">
          <el-input
            v-model="code"
            maxlength="8"
            :formatter="digitsOnly"
            :disabled="step === 'captcha'"
            clearable
            @keyup.enter="submit"
          />
        </el-form-item>
      </template>

      <!-- 账号密码登录 -->
      <template v-else>
        <el-form-item label="账号">
          <el-input ref="accountRef" v-model="account" :disabled="step === 'captcha'" clearable />
        </el-form-item>
        <el-form-item label="密码">
          <el-input
            v-model="password"
            type="password"
            show-password
            :disabled="step === 'captcha'"
            @keyup.enter="submit"
          />
        </el-form-item>
      </template>

      <!-- 滑块验证（服务器要求过阿里云人机校验），过完自动继续 -->
      <el-form-item v-show="step === 'captcha'" label="人机验证">
        <div id="c5-captcha-element" class="captcha-box"></div>
      </el-form-item>
    </el-form>

    <template #footer>
      <el-button @click="$emit('update:modelValue', false)">取消</el-button>
      <el-button type="primary" :loading="logging || (mode === 'pwd' && sending)" :disabled="!canSubmit" @click="submit">
        登录
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { ref, computed, watch, nextTick } from 'vue'
import { ElMessage } from 'element-plus'
import axios from 'axios'
import { apiUrls } from '@/config/api.js'

// device：数据源里已有的设备参数（x_device_id / rdi / x_ua 等），登录时复用，让令牌和设备身份一致
const props = defineProps({
  modelValue: Boolean,
  device: { type: Object, default: () => ({}) },
})
const emit = defineEmits(['update:modelValue', 'success'])

const mode = ref('sms')            // sms 验证码登录 / pwd 账号密码登录
const account = ref('')            // 验证码登录=手机号，账号密码登录=账号
const password = ref('')
const code = ref('')
const step = ref('input')          // input / captcha（正在过滑块）
const codeSent = ref(false)        // 当前手机号是否已发出验证码
const sending = ref(false)
const logging = ref(false)
const countdown = ref(0)
const accountRef = ref(null)
let captchaInstance = null
let countdownTimer = null

const ALIYUN_JS = 'https://o.alicdn.com/captcha-frontend/aliyunCaptcha/AliyunCaptcha.js'

const digitsOnly = (v) => String(v).replace(/\D/g, '')
const errText = (e) => e.response?.data?.message || e.message

// 登录按钮是否可点：验证码登录要发过验证码且填了码；账号密码登录要账号和密码都有；过滑块期间不可点
const canSubmit = computed(() => {
  if (step.value === 'captcha') return false
  if (mode.value === 'sms') return codeSent.value && !!code.value.trim()
  return !!account.value.trim() && !!password.value
})

const focusFirst = () => nextTick(() => accountRef.value?.focus?.())

const stopCountdown = () => {
  clearInterval(countdownTimer)
  countdown.value = 0
}

const startCountdown = () => {
  countdown.value = 60
  clearInterval(countdownTimer)
  countdownTimer = setInterval(() => {
    if (--countdown.value <= 0) clearInterval(countdownTimer)
  }, 1000)
}

const destroyCaptcha = () => {
  if (captchaInstance) {
    try { captchaInstance.destroyCaptcha?.() } catch { /* ignore */ }
    captchaInstance = null
  }
}

// 改了手机号：之前发的验证码对应的是旧号码，作废
watch(account, () => {
  if (mode.value === 'sms' && codeSent.value) {
    codeSent.value = false
    code.value = ''
    stopCountdown()
  }
})

const onModeChange = () => {
  account.value = ''
  password.value = ''
  code.value = ''
  codeSent.value = false
  step.value = 'input'
  stopCountdown()
  destroyCaptcha()
  focusFirst()
}

const loadAliyunScript = () => new Promise((resolve, reject) => {
  if (window.initAliyunCaptcha) return resolve()
  const s = document.createElement('script')
  s.src = ALIYUN_JS
  s.onload = () => resolve()
  s.onerror = () => reject(new Error('验证码脚本加载失败，请检查网络'))
  document.head.appendChild(s)
})

// 两种登录方式共用同一个阿里云滑块（与 C5 App 内嵌的是同一套配置），过了之后由 onDone 接力
const renderCaptcha = async (cfg, onDone) => {
  await loadAliyunScript()
  destroyCaptcha()
  window.initAliyunCaptcha({
    SceneId: cfg.sceneId,
    prefix: cfg.prefix,
    mode: 'embed',
    element: '#c5-captcha-element',
    button: '#c5-captcha-element',
    getInstance: (instance) => { captchaInstance = instance },
    success: onDone,
    fail: () => ElMessage.warning('验证未通过，请重试'),
    slideStyle: { width: 300, height: 40 },
    language: 'cn',
    region: cfg.region || 'cn',
  })
}

// ------------------------------------------------------------ 验证码登录

const getCode = async () => {
  if (sending.value || countdown.value > 0 || step.value === 'captcha') return
  if (!/^\d{6,15}$/.test(account.value.trim())) {
    ElMessage.warning('请输入正确的手机号')
    return
  }
  sending.value = true
  try {
    const { data } = await axios.post(apiUrls.c5gameLoginSendCode(), {
      phone: account.value.trim(),
      device: props.device,
    })
    if (!data.success) {
      ElMessage.error(data.message || '发送失败')
      return
    }
    if (data.need_captcha) {
      step.value = 'captcha'
      await renderCaptcha(data.captcha, onSmsCaptchaSuccess)
    } else {
      codeSent.value = true
      startCountdown()
      ElMessage.success('验证码已发送')
    }
  } catch (e) {
    step.value = 'input'
    ElMessage.error('发送验证码失败: ' + errText(e))
  } finally {
    sending.value = false
  }
}

const onSmsCaptchaSuccess = async (captchaVerifyParam) => {
  try {
    const { data } = await axios.post(apiUrls.c5gameLoginVerifyCaptcha(), {
      phone: account.value.trim(),
      captchaVerifyParam,
    })
    if (data.success && data.sent) {
      step.value = 'input'
      codeSent.value = true
      startCountdown()
      ElMessage.success('验证码已发送')
    } else {
      ElMessage.error(data.message || '滑块校验失败')
    }
  } catch (e) {
    ElMessage.error('滑块校验失败: ' + errText(e))
  }
}

const submitLogin = async () => {
  logging.value = true
  try {
    const { data } = await axios.post(apiUrls.c5gameLoginSubmit(), {
      phone: account.value.trim(),
      code: code.value.trim(),
    })
    finish(data)
  } catch (e) {
    ElMessage.error('登录失败: ' + errText(e))
  } finally {
    logging.value = false
  }
}

// ------------------------------------------------------------ 账号密码登录

const submitPwd = async () => {
  sending.value = true
  try {
    const { data } = await axios.post(apiUrls.c5gameLoginPwdPrepare(), {
      username: account.value.trim(),
      device: props.device,
    })
    if (!data.success) {
      ElMessage.error(data.message || '登录准备失败')
      return
    }
    if (data.need_captcha) {
      step.value = 'captcha'
      await renderCaptcha(data.captcha, pwdLogin)
    } else {
      await pwdLogin('')
    }
  } catch (e) {
    step.value = 'input'
    ElMessage.error('登录失败: ' + errText(e))
  } finally {
    sending.value = false
  }
}

const pwdLogin = async (captchaVerifyParam) => {
  logging.value = true
  try {
    const { data } = await axios.post(apiUrls.c5gameLoginPwdSubmit(), {
      username: account.value.trim(),
      password: password.value,
      captchaVerifyParam,
    })
    if (!finish(data, true)) step.value = 'input'
  } catch (e) {
    step.value = 'input'
    ElMessage.error('登录失败: ' + errText(e))
  } finally {
    logging.value = false
  }
}

// 底部「登录」按钮与回车共用入口
const submit = () => {
  if (!canSubmit.value || logging.value || sending.value) return
  return mode.value === 'sms' ? submitLogin() : submitPwd()
}

// 登录结果统一处理：成功就把令牌交给表单（由表单自动保存）并关闭弹窗。
// 账号密码登录时把账号密码一并交出，表单会存进「自动登录」字段
const finish = (data, withCredentials = false) => {
  if (data.success) {
    ElMessage.success('登录成功')
    emit('success', withCredentials
      ? { ...data.data, login_username: account.value.trim(), login_password: password.value }
      : data.data)
    emit('update:modelValue', false)
    return true
  }
  ElMessage.error(data.message || '登录失败')
  return false
}

const reset = () => {
  mode.value = 'sms'
  account.value = ''
  password.value = ''
  code.value = ''
  codeSent.value = false
  step.value = 'input'
  stopCountdown()
  destroyCaptcha()
}
</script>

<style scoped>
/* 登录方式切换撑满整行 */
.mode-switch {
  display: flex;
  width: 100%;
}
.mode-switch :deep(.el-radio-button) {
  flex: 1;
}
.mode-switch :deep(.el-radio-button__inner) {
  width: 100%;
}

/* 手机号 + 获取验证码同一行 */
.inline-row {
  display: flex;
  gap: 8px;
  width: 100%;
}
.code-btn {
  flex: none;
  min-width: 96px;
  margin-left: 0;
}

.captcha-box {
  width: 100%;
  min-height: 40px;
}
</style>
