<template>
  <el-dialog
    :model-value="modelValue"
    title="手机号登录"
    width="440px"
    :close-on-click-modal="false"
    append-to-body
    @update:model-value="$emit('update:modelValue', $event)"
    @opened="focusPhone"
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
            clearable
            @keyup.enter="getCode"
          />
          <el-button
            type="primary"
            plain
            class="code-btn"
            :loading="sending"
            :disabled="countdown > 0 || !phone.trim()"
            @click="getCode"
          >
            {{ countdown > 0 ? countdown + 's' : codeSent ? '重新发送' : '获取验证码' }}
          </el-button>
        </div>
      </el-form-item>

      <!-- 服务器要求上行短信校验：用户本人用该手机号发送指定内容后直接登录 -->
      <template v-if="smsUp">
        <el-form-item label="发送内容">
          <el-input :model-value="smsUp.content" readonly />
        </el-form-item>
        <el-form-item label="发送号码">
          <el-input :model-value="smsUp.number" readonly />
        </el-form-item>
      </template>

      <el-form-item v-else label="验证码">
        <el-input
          v-model="code"
          maxlength="6"
          :formatter="digitsOnly"
          clearable
          @keyup.enter="submit"
        />
      </el-form-item>
    </el-form>

    <template #footer>
      <el-button @click="$emit('update:modelValue', false)">取消</el-button>
      <el-button type="primary" :loading="logging" :disabled="!canSubmit" @click="submit">登录</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { ref, computed, watch, nextTick } from 'vue'
import { ElMessage } from 'element-plus'
import axios from 'axios'
import { apiUrls } from '@/config/api.js'

// existing：数据源表单里已有的设备字段（deviceid / deviceInfo / uk 等），登录时沿用，令牌与设备身份保持一致
const props = defineProps({
  modelValue: Boolean,
  existing: { type: Object, default: () => ({}) },
})
const emit = defineEmits(['update:modelValue', 'success'])

const TCAPTCHA_JS = 'https://turing.captcha.qcloud.com/TCaptcha.js'

const phone = ref('')
const code = ref('')
const device = ref(null)       // 本次登录使用的设备身份，发码与登录必须一致
const codeSent = ref(false)
const smsUp = ref(null)        // {number, content}：服务器要求上行短信校验
const sending = ref(false)
const logging = ref(false)
const countdown = ref(0)
const phoneRef = ref(null)
let countdownTimer = null
let scriptLoading = null

const digitsOnly = (v) => String(v).replace(/\D/g, '')
const errText = (e) => e.response?.data?.msg || e.message

const canSubmit = computed(() => {
  if (sending.value) return false
  if (smsUp.value) return true
  return codeSent.value && !!code.value.trim()
})

const focusPhone = () => nextTick(() => phoneRef.value?.focus?.())

const stopCountdown = () => {
  clearInterval(countdownTimer)
  countdown.value = 0
}

const startCountdown = (secs) => {
  countdown.value = secs || 60
  clearInterval(countdownTimer)
  countdownTimer = setInterval(() => {
    if (--countdown.value <= 0) clearInterval(countdownTimer)
  }, 1000)
}

// 改了手机号：之前的验证码 / 上行短信校验都作废
watch(phone, () => {
  codeSent.value = false
  smsUp.value = null
  code.value = ''
  stopCountdown()
})

const loadTCaptcha = () => {
  if (window.TencentCaptcha) return Promise.resolve()
  if (!scriptLoading) {
    scriptLoading = new Promise((resolve, reject) => {
      const s = document.createElement('script')
      s.src = TCAPTCHA_JS
      s.onload = () => resolve()
      s.onerror = () => {
        scriptLoading = null
        reject(new Error('验证码脚本加载失败，请检查网络'))
      }
      document.head.appendChild(s)
    })
  }
  return scriptLoading
}

// 腾讯验证码由用户本人完成，只把 ticket / randstr 交给后端转发
const runTCaptcha = async (appId) => {
  await loadTCaptcha()
  return new Promise((resolve, reject) => {
    const captcha = new window.TencentCaptcha(String(appId), (res) => {
      if (res && res.ret === 0 && res.ticket) resolve({ ticket: res.ticket, randstr: res.randstr })
      else reject(new Error(res?.ret === 2 ? '已取消验证' : '验证未通过，请重试'))
    })
    captcha.show()
  })
}

const ensureDevice = async () => {
  if (device.value) return
  const { data } = await axios.post(apiUrls.yyypLoginConfig(), { existing: props.existing })
  if (data.code !== 200) throw new Error(data.msg || '获取设备信息失败')
  device.value = data.data.device
}

const sendCode = async (captcha) => {
  const { data } = await axios.post(apiUrls.yyypLoginSendCode(), {
    phone: phone.value.trim(),
    device: device.value,
    captcha,
  })
  if (data.code !== 200) throw new Error(data.msg || '发送失败')
  const result = data.data
  if (result.status === 'captcha') {
    return sendCode(await runTCaptcha(result.captcha_app_id))
  }
  if (result.status === 'sms_up') {
    smsUp.value = { number: result.number, content: result.content }
    return
  }
  codeSent.value = true
  startCountdown(result.secs)
  ElMessage.success('验证码已发送')
}

const getCode = async () => {
  if (sending.value || countdown.value > 0) return
  if (!/^\d{11}$/.test(phone.value.trim())) {
    ElMessage.warning('请输入 11 位手机号')
    return
  }
  sending.value = true
  try {
    await ensureDevice()
    await sendCode()
  } catch (e) {
    ElMessage.error('发送验证码失败: ' + errText(e))
  } finally {
    sending.value = false
  }
}

const submit = async () => {
  if (!canSubmit.value || logging.value) return
  logging.value = true
  try {
    const { data } = await axios.post(apiUrls.yyypLogin(), {
      phone: phone.value.trim(),
      code: code.value.trim(),
      sms_up: !!smsUp.value,
      device: device.value,
    })
    if (data.code !== 200) {
      ElMessage.error(data.msg || '登录失败')
      return
    }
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
  device.value = null
  codeSent.value = false
  smsUp.value = null
  stopCountdown()
}
</script>

<style scoped>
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
</style>
