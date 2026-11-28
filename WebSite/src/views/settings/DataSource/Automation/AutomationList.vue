<template>
  <!-- 自动化列表：每项一个执行间隔 + 启停开关 -->
  <div class="automation-list">
    <el-empty v-if="!items.length" description="暂无可配置的自动化" :image-size="60" />
    <div
      v-for="item in items"
      :key="item.key"
      class="detail-item"
      :class="`detail-item--${item.status}`"
    >
      <div class="detail-item-main">
        <span class="detail-item-name">{{ item.methodLabel }}</span>
        <el-tag v-if="item.status === 'unavailable'" size="small" type="info" effect="plain">未配置</el-tag>
        <el-tag v-else-if="item.task?.status === '执行中'" size="small" type="success" effect="plain">执行中</el-tag>
      </div>

      <div class="detail-item-actions">
        <!-- 库存组件价格更新：价格来源 -->
        <template v-if="item.kind === 'stock'">
          <el-select
            v-if="item.task"
            :model-value="item.task.config.source || 'database'"
            size="small"
            style="width: 170px"
            @change="(val) => automation.updateStockSource(item.task, val)"
          >
            <el-option v-for="opt in STOCK_PRICE_SOURCE_OPTIONS" :key="opt.value" :label="opt.label" :value="opt.value" />
          </el-select>
          <el-select v-else v-model="createSource[item.key]" size="small" style="width: 170px">
            <el-option v-for="opt in STOCK_PRICE_SOURCE_OPTIONS" :key="opt.value" :label="opt.label" :value="opt.value" />
          </el-select>
        </template>
        <el-checkbox
          v-if="!item.task && item.taskType === 'platform_youpin_price'"
          v-model="createSync[item.key]"
          size="small"
          :disabled="!item.available"
        >
          同步历史
        </el-checkbox>
        <!-- 执行间隔：已创建的修改即生效；未创建的作为开启时的间隔 -->
        <el-select
          v-if="item.task"
          :model-value="item.task.interval"
          size="small"
          style="width: 90px"
          @change="(val) => automation.updateTaskInterval(item.task, val)"
        >
          <el-option v-for="opt in intervalOptions(item)" :key="opt.value" :label="opt.label" :value="opt.value" />
        </el-select>
        <el-select
          v-else
          v-model="createInterval[item.key]"
          size="small"
          style="width: 90px"
          :disabled="!item.available"
        >
          <el-option v-for="opt in intervalOptions(item)" :key="opt.value" :label="opt.label" :value="opt.value" />
        </el-select>
        <!-- 启停开关：未创建时打开即创建并启用 -->
        <el-switch
          :model-value="item.status === 'running'"
          :loading="switchingKey === item.key"
          :disabled="!item.available"
          @change="(val) => handleSwitch(item, val)"
        />
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, watchEffect } from 'vue'
import { INTERVAL_OPTIONS, STOCK_PRICE_SOURCE_OPTIONS } from './useSourceAutomation.js'

// automation: reactive(useSourceAutomation(...))；items: getSourceAutomations / getAccountAutomations 的结果
const props = defineProps({
  automation: { type: Object, required: true },
  items: { type: Array, required: true }
})

const switchingKey = ref('')
const createInterval = reactive({})
const createSync = reactive({})
const createSource = reactive({})

// 库存组件价格更新最短 15 分钟
const intervalOptions = (item) =>
  item.kind === 'stock' ? INTERVAL_OPTIONS.filter(o => o.value >= 15) : INTERVAL_OPTIONS

// 未创建项的本地输入默认值：间隔 30 分钟、同步历史
watchEffect(() => {
  props.items.forEach(item => {
    if (createInterval[item.key] === undefined) createInterval[item.key] = 30
    if (createSync[item.key] === undefined) createSync[item.key] = true
    if (createSource[item.key] === undefined) createSource[item.key] = 'csqaq'
  })
})

// 开关：未创建 → 创建并启用；已创建 → 启动 / 停止
const handleSwitch = async (item, on) => {
  if (switchingKey.value) return
  switchingKey.value = item.key
  try {
    if (!item.task) {
      if (on) {
        await props.automation.createAutomation(item, {
          interval: createInterval[item.key] ?? 30,
          syncHistory: createSync[item.key] ?? true,
          source: createSource[item.key] ?? 'csqaq'
        }, true)
      }
    } else if (on) {
      await props.automation.startTask(item.task)
    } else {
      await props.automation.stopTask(item.task)
    }
  } finally {
    switchingKey.value = ''
  }
}
</script>

<style scoped>
.automation-list {
  width: 100%;
}

.detail-item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 4px 0;
  border-radius: 6px;
}

.detail-item:hover {
  background: rgba(64, 158, 255, 0.06);
}

.detail-item--unavailable {
  opacity: 0.55;
}

.detail-item-main {
  display: flex;
  align-items: center;
  gap: 10px;
}

.detail-item-name {
  color: var(--text-primary);
  font-size: 14px;
}

.detail-item-actions {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
}

</style>
