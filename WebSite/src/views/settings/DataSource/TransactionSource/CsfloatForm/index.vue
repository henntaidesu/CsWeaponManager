<template>
  <div class="csfloat-form">
    <el-form-item>
      <div style="display: flex; gap: 12px; width: 100%;">
        <el-button
          type="success"
          @click="startCsfloatTokenCollection"
          :loading="csfloatTokenLoading"
          :disabled="csfloatTokenStatus === 'success'"
          style="flex: 1; margin-left: 0;"
        >
          {{ csfloatTokenLoading ? '正在获取令牌...' : csfloatTokenStatus === 'success' ? '✓ 令牌已获取' : '获取令牌' }}
        </el-button>
        <el-button type="primary" plain :loading="steamQuickLogging" @click="steamQuickLogin" style="flex: 1; margin-left: 0;">
          Steam 登录
        </el-button>
      </div>
      <div v-if="csfloatTokenStatus === 'waiting'" style="width: 100%; box-sizing: border-box; margin-top: 10px; padding: 10px; background: var(--bg-tertiary); border-radius: 4px; border-left: 3px solid var(--accent-orange);">
        <div style="color: var(--accent-orange); font-weight: 500; margin-bottom: 5px;">
          <el-icon><Loading /></el-icon> 等待浏览器访问...
        </div>
        <div style="color: var(--text-secondary); font-size: 12px;">
          1. 在浏览器中配置代理: <strong>{{ proxyAddress || '...' }}</strong><br/>
          2. 访问已经登录的 https://csfloat.com<br/>
          3. 系统将自动获取令牌
        </div>
      </div>
      <div v-if="csfloatTokenStatus === 'success'" style="width: 100%; box-sizing: border-box; margin-top: 10px; padding: 10px; background: var(--bg-tertiary); border-radius: 4px; border-left: 3px solid var(--accent-green);">
        <div style="color: var(--accent-green); font-weight: 500;">
          <el-icon><CircleCheck /></el-icon> 令牌获取成功!
        </div>
      </div>
    </el-form-item>

    <CsfloatSteamLoginDialog v-model="steamLoginVisible" :steam-id="form.csfloatSteamID" @success="onSteamLoginSuccess" />

    <el-collapse v-model="collapseState">
      <el-collapse-item title="CsFloat配置" name="config">
        <el-form-item label="User-Agent" required>
          <el-input 
            v-model="form.csfloatUserAgent" 
            placeholder="请输入User-Agent"
          />
        </el-form-item>
        <el-form-item label="Referer" required>
          <el-input 
            v-model="form.csfloatReferer" 
            placeholder="请输入Referer"
          />
        </el-form-item>
        <el-form-item label="Accept" required>
          <el-input 
            v-model="form.csfloatAccept" 
            placeholder="请输入Accept"
          />
        </el-form-item>
        <el-form-item label="X-App-Version" required>
          <el-input 
            v-model="form.csfloatXAppVersion" 
            placeholder="请输入X-App-Version"
          />
        </el-form-item>
        <el-form-item label="Host" required>
          <el-input 
            v-model="form.csfloatHost" 
            placeholder="请输入Host"
          />
        </el-form-item>
        <el-form-item label="Connection" required>
          <el-input 
            v-model="form.csfloatConnection" 
            placeholder="请输入Connection"
          />
        </el-form-item>
        <el-form-item label="Accept-Encoding" required>
          <el-input 
            v-model="form.csfloatAcceptEncoding" 
            placeholder="请输入Accept-Encoding"
          />
        </el-form-item>
        <el-form-item label="Cookie" required>
          <el-input 
            v-model="form.csfloatCookie" 
            type="textarea"
            :rows="3"
            placeholder="请输入Cookie"
          />
        </el-form-item>
        <el-form-item label="SteamID" required>
          <el-input 
            v-model="form.csfloatSteamID" 
            placeholder="请输入SteamID"
          />
        </el-form-item>
      </el-collapse-item>
    </el-collapse>
  </div>
</template>

<script>
import { ref, nextTick } from 'vue'
import { ElMessage } from 'element-plus'
import axios from 'axios'
import { apiUrls } from '@/config/api.js'
import useCsfloatForm from './useCsfloatForm.js'
import { Loading, CircleCheck } from '@element-plus/icons-vue'
import CsfloatSteamLoginDialog from './CsfloatSteamLoginDialog.vue'

export default {
  name: 'CsfloatForm',
  components: {
    Loading,
    CircleCheck,
    CsfloatSteamLoginDialog
  },
  props: {
    form: {
      type: Object,
      required: true
    },
    isEditMode: {
      type: Boolean,
      default: false
    },
    proxyAddress: {
      type: String,
      default: ''
    }
  },
  emits: ['update:form', 'update:proxyAddress', 'token-success'],
  setup(props, { emit }) {
    const csfloatFormState = useCsfloatForm(props, { emit })

    // Steam 登录（免抓包）：返回与抓包相同结构的数据，填进表单并触发保存
    const steamLoginVisible = ref(false)
    const steamQuickLogging = ref(false)

    const onSteamLoginSuccess = async (data) => {
      emit('update:form', {
        ...props.form,
        csfloatUserAgent: data['User-Agent'],
        csfloatReferer: data['Referer'],
        csfloatAccept: data['Accept'],
        csfloatXAppVersion: data['X-App-Version'],
        csfloatHost: data['Host'],
        csfloatConnection: data['Connection'],
        csfloatAcceptEncoding: data['Accept-Encoding'],
        csfloatCookie: data['Cookie'],
        csfloatSteamID: data.steamID
      })
      // 等父组件把表单值落到 editForm / inputForm 之后再触发保存
      await nextTick()
      ElMessage.info('登录成功，正在自动保存…')
      emit('token-success')
    }

    // 一键登录：表单已有 SteamID 且有同 SteamID 的 Steam 数据源时，直接用它的登录态走 OpenID；
    // 没有对应 Steam 数据源或其登录态已失效，才打开对话框（扫码 / 选其他账号）
    const steamQuickLogin = async () => {
      const steamId = String(props.form.csfloatSteamID || '').trim()
      if (!steamId) {
        steamLoginVisible.value = true
        return
      }
      steamQuickLogging.value = true
      try {
        const { data } = await axios.post(apiUrls.csfloatSteamLoginAccount(), { steam_id: steamId }, { timeout: 120000 })
        if (data.code === 200) {
          ElMessage.success('CSFloat 登录成功')
          await onSteamLoginSuccess(data.data)
          return
        }
        ElMessage.warning(data.msg || 'Steam 登录态不可用')
      } catch (e) {
        ElMessage.warning('Steam 登录态不可用: ' + (e.response?.data?.msg || e.message))
      } finally {
        steamQuickLogging.value = false
      }
      steamLoginVisible.value = true
    }

    return {
      ...csfloatFormState,
      steamLoginVisible,
      steamQuickLogging,
      steamQuickLogin,
      onSteamLoginSuccess
    }
  }
}
</script>
<style scoped src="./styles.css"></style>
