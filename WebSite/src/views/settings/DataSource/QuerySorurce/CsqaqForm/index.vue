<template>
  <div class="csqaq-form">
    <!-- 自动化配置（由数据源页面传入，仅编辑模式） -->
    <slot name="automation" />

    <el-collapse v-model="collapseState">
      <el-collapse-item title="CSQAQ配置" name="config">
        <el-form-item label="ApiToken" required>
          <el-input 
            v-model="form.csqaqApiToken" 
            type="textarea"
            :rows="3"
            placeholder="请输入ApiToken"
          />
        </el-form-item>
        <el-form-item label="ApiKEY申请链接">
          <a
            href="https://csqaq.com/detail"
            target="_blank"
            rel="noopener noreferrer"
            class="api-key-link"
          >https://csqaq.com/detail</a>
        </el-form-item>
      </el-collapse-item>
    </el-collapse>
  </div>
</template>

<script>
import useCsqaqForm from './useCsqaqForm.js'

export default {
  name: 'CsqaqForm',
  props: {
    form: {
      type: Object,
      required: true
    },
    isEditMode: {
      type: Boolean,
      default: false
    }
  },
  emits: ['update:form'],
  setup(props, { emit }) {
    return useCsqaqForm(props, { emit })
  }
}
</script>
<style scoped src="./styles.css"></style>
