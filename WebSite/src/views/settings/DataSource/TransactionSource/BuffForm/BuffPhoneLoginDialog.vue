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
      <el-form-item label="手机号">
        <div class="inline-row">
          <el-input
            ref="phoneRef"
            v-model="phone"
            maxlength="11"
            :formatter="digitsOnly"
            :disabled="loginStatus === 'success'"
            clearable
            @keyup.enter="getCode"
          />
          <el-button
            type="primary"
            plain
            class="code-btn"
            :loading="sending"
            :disabled="countdown > 0 || step === 'captcha' || loginStatus === 'success' || !phone.trim()"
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
          :disabled="loginStatus === 'success'"
          clearable
          @keyup.enter="submit"
        />
      </el-form-item>

      <el-form-item v-show="step === 'captcha'" label="人机验证">
        <div id="buff-captcha-element" class="captcha-box"></div>
      </el-form-item>
    </el-form>

    <template #footer>
      <el-button @click="$emit('update:modelValue', false)">取消</el-button>
      <el-button type="primary" :loading="logging" :disabled="!canSubmit" @click="submit">
        {{ loginStatus === 'success' ? '✓ 已登录' : '登录' }}
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { ref, computed, watch, nextTick } from 'vue'
import { ElMessage } from 'element-plus'
import axios from 'axios'
import { apiUrls } from '@/config/api.js'

// device：编辑已有数据源时传入已采集的设备 config（snake_case），登录复用保持设备身份一致
const props = defineProps({
  modelValue: Boolean,
  device: { type: Object, default: () => ({}) },
})
const emit = defineEmits(['update:modelValue', 'success'])

const NECAPTCHA_JS = 'https://cstaticdun.126.net/load.min.js'

const phone = ref('')
const code = ref('')
const step = ref('input')        // input / captcha
const codeSent = ref(false)
const sending = ref(false)
const logging = ref(false)
const countdown = ref(0)
const loginStatus = ref('')
const phoneRef = ref(null)

// initSdk + getCp 的产物，发码/登录都要带回
const session = ref(null)
const device = ref(null)
const captureVersion = ref('')
let captchaInstance = null
let countdownTimer = null

const digitsOnly = (v) => String(v).replace(/\D/g, '')
const errText = (e) => e.response?.data?.msg || e.response?.data?.message || e.message

const canSubmit = computed(() =>
  step.value !== 'captcha' && loginStatus.value !== 'success' && codeSent.value && !!code.value.trim(),
)

const focusFirst = () => nextTick(() => phoneRef.value?.focus?.())

const stopCountdown = () => { clearInterval(countdownTimer); countdown.value = 0 }
const startCountdown = () => {
  countdown.value = 60
  clearInterval(countdownTimer)
  countdownTimer = setInterval(() => { if (--countdown.value <= 0) clearInterval(countdownTimer) }, 1000)
}

const destroyCaptcha = () => {
  if (captchaInstance) {
    try { captchaInstance.destroy?.() } catch { /* ignore */ }
    captchaInstance = null
  }
}

// 换手机号作废已发验证码与会话
watch(phone, () => {
  if (codeSent.value) { codeSent.value = false; code.value = ''; stopCountdown() }
})

const loadCaptchaScript = () => new Promise((resolve, reject) => {
  if (window.initNECaptcha) return resolve()
  const s = document.createElement('script')
  s.src = NECAPTCHA_JS
  s.onload = () => resolve()
  s.onerror = () => reject(new Error('验证码脚本加载失败，请检查网络'))
  document.head.appendChild(s)
})

// 网易易盾智能无感：用户本人完成后 onVerify 拿到 validate，转发给后端发短信
const renderCaptcha = async (captchaId) => {
  await loadCaptchaScript()
  destroyCaptcha()
  window.initNECaptcha({
    captchaId,
    element: '#buff-captcha-element',
    mode: 'popup',
    apiVersion: 2,
    width: '320px',
    onVerify: (err, data) => {
      if (err || !data?.validate) return
      sendCode(data.validate)
    },
  }, (instance) => {
    captchaInstance = instance
    instance.popUp?.()
  }, () => ElMessage.error('验证码初始化失败，请重试'))
}

const getCode = async () => {
  if (sending.value || countdown.value > 0 || step.value === 'captcha') return
  if (!/^\d{11}$/.test(phone.value.trim())) { ElMessage.warning('请输入 11 位手机号'); return }
  sending.value = true
  try {
    const { data } = await axios.post(apiUrls.buffLoginConfig(), { device: props.device })
    if (data.code !== 200) { ElMessage.error(data.msg || '获取登录配置失败'); return }
    session.value = data.data.session
    device.value = data.data.device
    captureVersion.value = data.data.capture_version || ''
    if (data.data.need_captcha) {
      step.value = 'captcha'
      await renderCaptcha(data.data.captcha_id)
    } else {
      await sendCode('')
    }
  } catch (e) {
    step.value = 'input'
    ElMessage.error('获取验证码失败: ' + errText(e))
  } finally {
    sending.value = false
  }
}

const sendCode = async (captcha) => {
  try {
    const { data } = await axios.post(apiUrls.buffLoginSendCode(), {
      phone: phone.value.trim(),
      captcha,
      capture_version: captureVersion.value,
      session: session.value,
    })
    step.value = 'input'
    destroyCaptcha()
    if (data.code !== 200) { ElMessage.error(data.msg || '发送失败'); return }
    codeSent.value = true
    startCountdown()
    ElMessage.success('验证码已发送')
  } catch (e) {
    step.value = 'input'
    destroyCaptcha()
    ElMessage.error('发送验证码失败: ' + errText(e))
  }
}

const submit = async () => {
  if (!canSubmit.value || logging.value) return
  logging.value = true
  try {
    const { data } = await axios.post(apiUrls.buffLogin(), {
      phone: phone.value.trim(),
      code: code.value.trim(),
      session: session.value,
      device: device.value,
    })
    if (data.code !== 200) { ElMessage.error(data.msg || '登录失败'); return }
    loginStatus.value = 'success'
    ElMessage.success('登录成功')
    emit('success', data.data)
    emit('update:modelValue', false)
  } catch (e) {
    ElMessage.error('登录失败: ' + errText(e))
  } finally {
    logging.value = false
  }
}

const reset = () => {
  phone.value = ''
  code.value = ''
  step.value = 'input'
  codeSent.value = false
  loginStatus.value = ''
  session.value = null
  device.value = null
  captureVersion.value = ''
  stopCountdown()
  destroyCaptcha()
}
</script>

<style scoped>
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
