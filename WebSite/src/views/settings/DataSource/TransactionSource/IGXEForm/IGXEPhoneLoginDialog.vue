<template>
  <el-dialog
    :model-value="modelValue"
    title="手机号登录"
    width="440px"
    :close-on-click-modal="false"
    append-to-body
    @update:model-value="$emit('update:modelValue', $event)"
    @closed="reset"
  >
    <el-form label-width="72px" @submit.prevent>
      <el-form-item label="手机号">
        <div class="inline-row">
          <el-input v-model="phone" maxlength="11" clearable @keyup.enter="sendCode" />
          <el-button
            type="primary"
            plain
            :loading="sending"
            :disabled="countdown > 0 || !phone.trim()"
            @click="sendCode"
          >
            {{ countdown > 0 ? countdown + 's' : '获取验证码' }}
          </el-button>
        </div>
      </el-form-item>
      <el-form-item label="验证码">
        <el-input v-model="code" maxlength="6" clearable @keyup.enter="submit" />
      </el-form-item>
    </el-form>

    <template #footer>
      <el-button @click="$emit('update:modelValue', false)">取消</el-button>
      <el-button type="primary" :loading="logging" :disabled="!device || !code.trim()" @click="submit">登录</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { ref, onBeforeUnmount } from 'vue'
import { ElMessage } from 'element-plus'
import axios from 'axios'
import { apiUrls } from '@/config/api.js'
import { runGeetest4 } from '@/utils/geetest4.js'

// deviceInfo / userAgent：编辑已有账号时沿用原设备标识，避免同一账号频繁换设备触发风控
const props = defineProps({
  modelValue: Boolean,
  deviceInfo: { type: String, default: '' },
  userAgent: { type: String, default: '' },
})
const emit = defineEmits(['update:modelValue', 'success'])

const phone = ref('')
const code = ref('')
const device = ref(null)  // 本次登录使用的设备标识，发码与登录必须一致
const sending = ref(false)
const logging = ref(false)
const countdown = ref(0)
let timer = null

const startCountdown = () => {
  countdown.value = 60
  clearInterval(timer)
  timer = setInterval(() => {
    countdown.value -= 1
    if (countdown.value <= 0) clearInterval(timer)
  }, 1000)
}

// 获取验证码：取极验配置 → 用户完成极验 → 请求 IGXE 发短信
const sendCode = async () => {
  const p = phone.value.trim()
  if (!/^\d{11}$/.test(p)) {
    ElMessage.warning('请输入 11 位手机号')
    return
  }
  sending.value = true
  try {
    const configRes = await axios.post(apiUrls.igxeLoginConfig(), {
      device_info: props.deviceInfo || '',
      user_agent: props.userAgent || ''
    })
    if (configRes.data.code !== 200) {
      ElMessage.error(configRes.data.msg || '获取登录配置失败')
      return
    }
    device.value = configRes.data.data.device

    const captcha = await runGeetest4(configRes.data.data.captcha_id)

    const sendRes = await axios.post(apiUrls.igxeLoginSendCode(), { phone: p, captcha, device: device.value })
    if (sendRes.data.code === 200) {
      ElMessage.success(sendRes.data.msg || '验证码已发送')
      startCountdown()
    } else {
      ElMessage.error(sendRes.data.msg || '发送验证码失败')
    }
  } catch (error) {
    ElMessage.warning(error.message || '发送验证码失败')
  } finally {
    sending.value = false
  }
}

const submit = async () => {
  if (!device.value) {
    ElMessage.warning('请先获取验证码')
    return
  }
  if (!/^\d{4,6}$/.test(code.value.trim())) {
    ElMessage.warning('请输入短信验证码')
    return
  }
  logging.value = true
  try {
    const res = await axios.post(apiUrls.igxeLogin(), {
      phone: phone.value.trim(),
      code: code.value.trim(),
      device: device.value
    })
    if (res.data.code === 200) {
      ElMessage.success('IGXE 登录成功')
      emit('success', res.data.data)
      emit('update:modelValue', false)
    } else {
      ElMessage.error(res.data.msg || '登录失败')
    }
  } catch (error) {
    ElMessage.error('登录失败: ' + (error.message || '网络错误'))
  } finally {
    logging.value = false
  }
}

const reset = () => {
  clearInterval(timer)
  countdown.value = 0
  code.value = ''
  device.value = null
}

onBeforeUnmount(() => clearInterval(timer))
</script>

<style scoped>
.inline-row {
  display: flex;
  gap: 8px;
  width: 100%;
}
.inline-row .el-input {
  flex: 1;
}
</style>
