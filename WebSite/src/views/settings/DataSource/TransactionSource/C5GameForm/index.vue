<template>
  <div class="c5game-form">
    <el-form-item>
      <div style="display: flex; gap: 12px; width: 100%;">
        <el-button
          type="success"
          @click="startC5GameTokenCollection"
          :loading="c5gameTokenLoading"
          :disabled="c5gameTokenStatus === 'success'"
          style="flex: 1; margin-left: 0;"
        >
          {{ c5gameTokenLoading ? '正在获取令牌...' : c5gameTokenStatus === 'success' ? '✓ 令牌已获取' : '获取令牌' }}
        </el-button>
        <el-button type="primary" plain @click="openPhoneLogin" style="flex: 1; margin-left: 0;">
          手机登录
        </el-button>
      </div>
      <div v-if="c5gameTokenStatus === 'waiting'" style="width: 100%; box-sizing: border-box; margin-top: 10px; padding: 10px; background: var(--bg-tertiary); border-radius: 4px; border-left: 3px solid var(--accent-orange);">
        <div style="color: var(--accent-orange); font-weight: 500; margin-bottom: 5px;">
          <el-icon><Loading /></el-icon> 等待手机APP访问...
        </div>
        <div style="color: var(--text-secondary); font-size: 12px;">
          1. 在手机WiFi设置中配置代理: <strong>{{ proxyAddress || '...' }}</strong><br/>
          2. 打开已经登录的C5 GAME APP<br/>
          3. 系统将自动获取令牌
        </div>
      </div>
      <div v-if="c5gameTokenStatus === 'success'" style="width: 100%; box-sizing: border-box; margin-top: 10px; padding: 10px; background: var(--bg-tertiary); border-radius: 4px; border-left: 3px solid var(--accent-green);">
        <div style="color: var(--accent-green); font-weight: 500;">
          <el-icon><CircleCheck /></el-icon> 令牌获取成功!
        </div>
      </div>
    </el-form-item>

    <C5PhoneLoginDialog v-model="phoneLoginVisible" :device="phoneLoginDevice" @success="onPhoneLoginSuccess" />

    <el-form-item label="自动登录">
      <el-switch
        v-model="autoLoginEnabled"
        active-text="开启"
        inactive-text="关闭"
        @change="handleAutoLoginSwitchChange"
      />
    </el-form-item>
    <el-form-item v-if="autoLoginEnabled" label="用户名" required>
      <el-input v-model="form.c5gameAutoLoginUsername" placeholder="请输入 C5 用户名" />
    </el-form-item>
    <el-form-item v-if="autoLoginEnabled" label="密码" required>
      <el-input
        v-model="form.c5gameAutoLoginPassword"
        type="password"
        show-password
        placeholder="请输入 C5 密码"
      />
    </el-form-item>
    
    <!-- 基础配置 -->
    <el-collapse v-model="basicCollapse" style="margin-bottom: 20px;">
      <el-collapse-item title="基础配置" name="basic">
        <el-form-item label="SteamID" required>
          <el-input v-model="form.steamID" placeholder="请输入SteamID" />
        </el-form-item>
        <el-form-item label="访问令牌" required>
          <el-input 
            v-model="form.c5gameAccessToken" 
            type="textarea"
            :rows="3"
            placeholder="请输入x-access-token"
          />
        </el-form-item>
      </el-collapse-item>
    </el-collapse>
    
    <!-- 设备信息配置 -->
    <el-collapse v-model="deviceCollapse" style="margin-bottom: 20px;">
      <el-collapse-item title="设备信息配置" name="device">
        <el-form-item label="设备ID" required>
          <el-input v-model="form.c5gameDeviceId" placeholder="请输入x-device-id" />
        </el-form-item>
        <el-form-item label="设备型号" required>
          <el-input v-model="form.c5gameDeviceModel" placeholder="请输入x-device-model" />
        </el-form-item>
        <el-form-item label="设备系统" required>
          <el-input v-model="form.c5gameDeviceOs" placeholder="请输入x-device-os" />
        </el-form-item>
      </el-collapse-item>
    </el-collapse>
    
    <!-- 应用信息配置 -->
    <el-collapse v-model="appCollapse" style="margin-bottom: 20px;">
      <el-collapse-item title="应用信息配置" name="app">
        <el-form-item label="User Agent" required>
          <el-input
            v-model="form.c5gameUserAgent"
            placeholder="须与 x-sign 同一次抓包，如 C5GAME App;409020;Flutter (Android)"
          />
        </el-form-item>
        <el-form-item label="应用版本号" required>
          <el-input v-model="form.c5gameAppVersionCode" placeholder="请输入x-app-version-code" />
        </el-form-item>
        <el-form-item label="应用渠道" required>
          <el-input v-model="form.c5gameAppChannel" placeholder="请输入x-app-channel" />
        </el-form-item>
        <el-form-item label="来源标识" required>
          <el-input v-model="form.c5gameSource" placeholder="请输入x-source" />
        </el-form-item>
      </el-collapse-item>
    </el-collapse>
    
    <!-- 签名与验证配置 -->
    <el-collapse v-model="signatureCollapse" style="margin-bottom: 20px;">
      <el-collapse-item title="签名与验证配置" name="signature">
        <el-form-item label="签名" required>
          <el-input v-model="form.c5gameSign" placeholder="请输入x-sign" />
        </el-form-item>
        <el-form-item label="风险设备信息" required>
          <el-input 
            v-model="form.c5gameRdi" 
            type="textarea"
            :rows="5"
            placeholder="请输入rdi（风险设备标识）"
          />
        </el-form-item>
      </el-collapse-item>
    </el-collapse>
    
    <!-- 系统配置 -->
    <el-collapse v-model="systemCollapse" style="margin-bottom: 20px;">
      <el-collapse-item title="系统配置" name="system">
        <el-form-item label="语言设置">
          <el-input v-model="form.c5gameAcceptLanguage" placeholder="请输入accept-language" />
        </el-form-item>
        <el-form-item label="UA标识">
          <el-input v-model="form.c5gameXUa" placeholder="须与 user-agent 同客户端，如 Dart/3.8.1 或 Dalvik/…" />
        </el-form-item>
        <el-form-item label="请求开始时间">
          <el-input v-model="form.c5gameStartReqTime" placeholder="请输入x-start-req-time" />
        </el-form-item>
        <el-form-item label="内容类型">
          <el-input v-model="form.c5gameContentType" placeholder="请输入content-type" />
        </el-form-item>
        <el-form-item label="编码方式">
          <el-input v-model="form.c5gameAcceptEncoding" placeholder="请输入accept-encoding" />
        </el-form-item>
      </el-collapse-item>
    </el-collapse>

  </div>
</template>

<script>
import { computed, ref, nextTick } from 'vue'
import { ElMessage } from 'element-plus'
import useC5GameForm from './useC5GameForm.js'
import { Loading, CircleCheck } from '@element-plus/icons-vue'
import C5PhoneLoginDialog from './C5PhoneLoginDialog.vue'

export default {
  name: 'C5GameForm',
  components: {
    Loading,
    CircleCheck,
    C5PhoneLoginDialog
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
    const c5FormState = useC5GameForm(props, { emit })

    // 手机号验证码登录（免抓包）：登录成功后把返回的令牌/设备信息填进表单并触发保存
    const phoneLoginVisible = ref(false)
    // 复用表单里已有的设备参数登录：令牌与设备身份一致，C5 才不会把请求当成「虚拟设备」
    const phoneLoginDevice = computed(() => ({
      x_device_id: props.form.c5gameDeviceId,
      rdi: props.form.c5gameRdi,
      x_ua: props.form.c5gameXUa,
      x_device_model: props.form.c5gameDeviceModel,
      x_device_os: props.form.c5gameDeviceOs,
      user_agent: props.form.c5gameUserAgent,
      x_app_version_code: props.form.c5gameAppVersionCode,
      x_app_channel: props.form.c5gameAppChannel,
      x_source: props.form.c5gameSource,
      accept_language: props.form.c5gameAcceptLanguage
    }))
    const openPhoneLogin = () => { phoneLoginVisible.value = true }
    const onPhoneLoginSuccess = async (data) => {
      const steamID = data.steamid || data.steamID || props.form.steamID
      // 账号密码登录：把账号密码存进「自动登录」字段；验证码登录不带这两项，保持原有设置不动
      const autoLogin = data.login_username && data.login_password
        ? {
            c5gameAutoLogin: true,
            c5gameAutoLoginUsername: data.login_username,
            c5gameAutoLoginPassword: data.login_password
          }
        : {}
      emit('update:form', {
        ...props.form,
        ...autoLogin,
        steamID,
        c5gameAccessToken: data.x_access_token,
        c5gameDeviceId: data.x_device_id,
        c5gameDeviceModel: data.x_device_model,
        c5gameDeviceOs: data.x_device_os,
        c5gameUserAgent: data.user_agent,
        c5gameAppVersionCode: data.x_app_version_code,
        c5gameAppChannel: data.x_app_channel,
        c5gameSource: data.x_source,
        c5gameSign: data.x_sign || '',
        c5gameRdi: data.rdi || '',
        c5gameAcceptLanguage: data.accept_language,
        c5gameXUa: data.x_ua || '',
        c5gameStartReqTime: data.x_start_req_time || '',
        c5gameContentType: data.content_type,
        c5gameAcceptEncoding: data.accept_encoding
      })
      if (!steamID) {
        // 没取到绑定的 SteamID：保存校验必然失败，提前说清楚，令牌已填入，补上 SteamID 后手动保存即可
        ElMessage.warning('登录成功，但未获取到绑定的 SteamID，请手动填写 SteamID 后点保存')
        return
      }
      // 等父组件把表单值落到 editForm 之后再触发保存，保存结果由保存流程自己提示
      await nextTick()
      ElMessage.info('登录成功，正在自动保存…')
      emit('token-success')
    }

    const autoLoginEnabled = computed({
      get: () => !!props.form.c5gameAutoLogin,
      set: (value) => {
        emit('update:form', {
          ...props.form,
          c5gameAutoLogin: !!value
        })
      }
    })

    const handleAutoLoginSwitchChange = (enabled) => {
      if (!enabled) {
        emit('update:form', {
          ...props.form,
          c5gameAutoLogin: false,
          c5gameAutoLoginUsername: '',
          c5gameAutoLoginPassword: ''
        })
      }
    }

    return {
      ...c5FormState,
      phoneLoginVisible,
      phoneLoginDevice,
      openPhoneLogin,
      onPhoneLoginSuccess,
      autoLoginEnabled,
      handleAutoLoginSwitchChange
    }
  }
}
</script>

<style scoped src="./styles.css"></style>

