<template>
  <el-dialog
    :model-value="modelValue"
    title="Steam 登录"
    width="440px"
    :close-on-click-modal="false"
    @update:model-value="$emit('update:modelValue', $event)"
    @opened="onOpened"
    @closed="reset"
  >
    <el-form label-width="72px" @submit.prevent>
      <el-form-item>
        <el-radio-group v-model="mode" class="mode-switch" :disabled="logging" @change="onModeChange">
          <el-radio-button value="account">已有 Steam 账号</el-radio-button>
          <el-radio-button value="qr">扫码登录</el-radio-button>
        </el-radio-group>
      </el-form-item>

      <el-form-item v-if="mode === 'account'" label="账号">
        <el-select v-model="steamId" :loading="accountsLoading" :disabled="logging" style="width: 100%;">
          <el-option
            v-for="a in accounts"
            :key="a.steamID"
            :label="a.dataName && a.dataName !== a.steamID ? `${a.dataName}（${a.steamID}）` : a.steamID"
            :value="a.steamID"
          />
        </el-select>
      </el-form-item>

      <div v-else class="qr-box" @click="qrStatus === 'expired' ? generateQr() : null">
        <el-icon v-if="qrLoading" class="is-loading" :size="32"><Loading /></el-icon>
        <template v-else-if="qrCode">
          <img :src="qrCode" alt="Steam 登录二维码" class="qr-img" :class="{ dim: qrStatus === 'expired' }" />
          <el-tag :type="qrTagType" style="margin-top: 10px;">{{ qrStatusText }}</el-tag>
        </template>
      </div>
    </el-form>

    <template #footer>
      <el-button @click="$emit('update:modelValue', false)">取消</el-button>
      <el-button
        v-if="mode === 'account'"
        type="primary"
        :loading="logging"
        :disabled="!steamId"
        @click="loginWithAccount"
      >
        登录
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { ref, computed, onBeforeUnmount } from 'vue'
import { ElMessage } from 'element-plus'
import { Loading } from '@element-plus/icons-vue'
import axios from 'axios'
import { apiUrls } from '@/config/api.js'

// steamId：表单当前的 SteamID。一键登录已用它对应的 Steam 数据源试过且失败，打开时直接走扫码
const props = defineProps({
  modelValue: Boolean,
  steamId: { type: String, default: '' },
})
const emit = defineEmits(['update:modelValue', 'success'])

const mode = ref('account')        // account 复用已有 Steam 数据源 / qr 扫码
const accounts = ref([])
const accountsLoading = ref(false)
const steamId = ref('')
const logging = ref(false)

const qrCode = ref('')
const qrSessionId = ref('')
const qrStatus = ref('')           // waiting / expired
const qrLoading = ref(false)
let pollTimer = null

const errText = (e) => e.response?.data?.msg || e.message

const qrStatusText = computed(() => ({
  waiting: '等待扫码',
  expired: '二维码已失效，点击刷新',
}[qrStatus.value] || ''))
const qrTagType = computed(() => (qrStatus.value === 'expired' ? 'warning' : 'info'))

const stopPolling = () => {
  clearTimeout(pollTimer)
  pollTimer = null
}

const loadAccounts = async () => {
  accountsLoading.value = true
  try {
    const { data } = await axios.get(apiUrls.csfloatSteamLoginAccounts())
    accounts.value = data.code === 200 ? (data.data || []) : []
    if (!accounts.value.some((a) => a.steamID === steamId.value)) {
      steamId.value = accounts.value[0]?.steamID || ''
    }
    // 没有已登录的 Steam 数据源时直接走扫码
    if (!accounts.value.length && mode.value === 'account') {
      mode.value = 'qr'
      generateQr()
    }
  } catch (e) {
    ElMessage.error('获取 Steam 账号失败: ' + errText(e))
  } finally {
    accountsLoading.value = false
  }
}

const onOpened = () => {
  if (props.steamId) {
    mode.value = 'qr'
    generateQr()
  }
  loadAccounts()
}

const onModeChange = () => {
  stopPolling()
  if (mode.value === 'qr' && !qrCode.value) generateQr()
}

// 登录结果统一处理：成功把数据交给表单（由表单自动保存）并关闭弹窗
const finish = (data) => {
  if (data.code === 200) {
    ElMessage.success('CSFloat 登录成功')
    emit('success', data.data)
    emit('update:modelValue', false)
    return true
  }
  ElMessage.error(data.msg || '登录失败')
  return false
}

const loginWithAccount = async () => {
  if (!steamId.value || logging.value) return
  logging.value = true
  try {
    const { data } = await axios.post(apiUrls.csfloatSteamLoginAccount(), { steam_id: steamId.value }, { timeout: 120000 })
    finish(data)
  } catch (e) {
    ElMessage.error('登录失败: ' + errText(e))
  } finally {
    logging.value = false
  }
}

const generateQr = async () => {
  stopPolling()
  qrLoading.value = true
  qrCode.value = ''
  qrStatus.value = ''
  try {
    const { data } = await axios.post(apiUrls.csfloatSteamLoginQrGenerate())
    if (data.code !== 200) {
      ElMessage.error(data.msg || '生成二维码失败')
      return
    }
    qrCode.value = data.data.qr_code
    qrSessionId.value = data.data.session_id
    qrStatus.value = 'waiting'
    schedulePoll((data.data.interval || 5) * 1000)
  } catch (e) {
    ElMessage.error('生成二维码失败: ' + errText(e))
  } finally {
    qrLoading.value = false
  }
}

const schedulePoll = (delay) => {
  stopPolling()
  pollTimer = setTimeout(pollQr, delay)
}

const pollQr = async () => {
  if (!props.modelValue || mode.value !== 'qr' || !qrSessionId.value) return
  try {
    const { data } = await axios.post(apiUrls.csfloatSteamLoginQrPoll(), { session_id: qrSessionId.value }, { timeout: 120000 })
    if (data.code === 202) {
      schedulePoll(3000)
      return
    }
    qrSessionId.value = ''
    if (!finish(data)) qrStatus.value = 'expired'
  } catch (e) {
    qrStatus.value = 'expired'
    ElMessage.error('登录失败: ' + errText(e))
  }
}

const reset = () => {
  stopPolling()
  mode.value = 'account'
  qrCode.value = ''
  qrSessionId.value = ''
  qrStatus.value = ''
  logging.value = false
}

onBeforeUnmount(stopPolling)
</script>

<style scoped>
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

.qr-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 240px;
  cursor: default;
}
.qr-img {
  width: 200px;
  height: 200px;
}
.qr-img.dim {
  opacity: 0.3;
  cursor: pointer;
}
</style>
