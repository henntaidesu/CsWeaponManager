<template>
  <div>
    <!-- 筛选器 -->
    <div class="filters card">
      <div class="flex flex-wrap gap-4 items-center">
        <el-select
          v-model="selectedAccount"
          placeholder="选择IGXE账号"
          class="account-select"
          @change="handleAccountChange"
        >
          <el-option
            v-for="acc in accountList"
            :key="acc.id"
            :label="acc.name"
            :value="acc.id"
          />
        </el-select>
        <el-input
          v-model="searchText"
          placeholder="搜索饰品名称..."
          prefix-icon="Search"
          class="search-input"
          clearable
        />
        <el-button type="primary" @click="loadRows" :loading="loading">刷新</el-button>
        <div class="batch-actions">
          <el-button
            v-if="currentTab.reprice"
            type="warning"
            :disabled="!selection.length"
            @click="openReprice()"
          >
            批量{{ currentTab.reprice.title }}
          </el-button>
          <el-button
            v-for="action in currentTab.actions"
            :key="action.key"
            :type="action.type"
            :disabled="!selection.length"
            :loading="submitting"
            @click="runAction(action)"
          >
            批量{{ action.label }}
          </el-button>
        </div>
      </div>
    </div>

    <!-- 分类选择栏 -->
    <div class="trade-type-bar card">
      <div class="trade-type-tabs">
        <div
          v-for="tab in tabs"
          :key="tab.value"
          class="trade-type-tab"
          :class="{ active: selectedTab === tab.value }"
          @click="handleTabChange(tab.value)"
        >
          <span class="trade-type-icon">{{ tab.icon }}</span>
          <span class="trade-type-label">{{ tab.label }}</span>
          <span class="trade-type-count">{{ counts[tab.value] ?? '-' }}</span>
        </div>
      </div>
    </div>

    <!-- 统计信息 -->
    <div class="inventory-stats">
      <div class="grid grid-2">
        <div class="card">
          <h3>{{ currentTab.label }}数量</h3>
          <p class="stat-number">{{ stats.count }}</p>
        </div>
        <div class="card">
          <h3>{{ currentTab.columns.find(c => c.money)?.label || '价格' }}合计</h3>
          <p class="stat-number">¥{{ stats.total }}</p>
        </div>
      </div>
    </div>

    <!-- 列表 -->
    <div class="table-container">
      <el-table
        :data="displayRows"
        v-loading="loading"
        element-loading-text="加载中..."
        style="width: 100%"
        row-key="id"
        :row-style="{ backgroundColor: 'transparent' }"
        :header-row-style="{ backgroundColor: 'var(--bg-tertiary)' }"
        height="calc(100vh - 400px)"
        @selection-change="handleSelectionChange"
      >
        <el-table-column
          v-if="currentTab.reprice || currentTab.actions.length"
          type="selection"
          width="48"
          fixed="left"
        />
        <el-table-column label="图片" width="144" align="center" fixed="left">
          <template #default="{ row }">
            <div class="weapon-image-cell">
              <img v-if="getImage(row)" :src="getImage(row)" :alt="row.market_name" class="weapon-img" />
              <span v-else class="no-image">无图</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="饰品名称" min-width="260">
          <template #default="{ row }">
            <div class="item-name-cell">
              <div class="item-title">{{ row.market_name || row.market_hash_name || row.id }}</div>
              <div class="item-extras">
                <el-tag
                  v-for="name in accessoryNames(row.sticker)"
                  :key="'s-' + name"
                  size="small"
                  type="info"
                >{{ name }}</el-tag>
                <el-tag
                  v-for="name in accessoryNames(row.pendant)"
                  :key="'p-' + name"
                  size="small"
                  type="warning"
                >{{ name }}</el-tag>
              </div>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="磨损" min-width="160">
          <template #default="{ row }">
            <div v-if="row.weapon_float !== null && row.weapon_float !== undefined">
              <div class="float-text">{{ row.weapon_float }}</div>
              <div class="float-bar">
                <div class="float-segment fn"></div>
                <div class="float-segment mw"></div>
                <div class="float-segment ft"></div>
                <div class="float-segment ww"></div>
                <div class="float-segment bs"></div>
                <div class="float-pointer" :style="{ left: `${parseFloat(row.weapon_float) * 100}%` }"></div>
              </div>
            </div>
            <span v-else class="muted">{{ row.exterior_name || '-' }}</span>
          </template>
        </el-table-column>
        <el-table-column
          v-for="col in currentTab.columns"
          :key="col.key"
          :label="col.label"
          min-width="110"
        >
          <template #default="{ row }">
            <span :class="{ 'money-cell': col.money }">{{ formatCell(row, col) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="状态" min-width="100">
          <template #default="{ row }">
            <span class="muted">{{ row.status_text || '-' }}</span>
          </template>
        </el-table-column>
        <el-table-column
          v-if="currentTab.reprice || currentTab.actions.length"
          label="操作"
          :width="70 * ((currentTab.reprice ? 1 : 0) + currentTab.actions.length) + 30"
          fixed="right"
        >
          <template #default="{ row }">
            <el-button
              v-if="currentTab.reprice"
              size="small"
              type="warning"
              @click.stop="openReprice([row])"
            >改价</el-button>
            <el-button
              v-for="action in currentTab.actions"
              :key="action.key"
              size="small"
              :type="action.type"
              @click.stop="runAction(action, [row])"
            >{{ action.label }}</el-button>
          </template>
        </el-table-column>
      </el-table>
      <div class="table-footer">
        <span>共 {{ displayRows.length }} 条数据</span>
      </div>
    </div>

    <!-- 改价弹窗 -->
    <el-dialog
      v-model="repriceVisible"
      :title="currentTab.reprice?.title"
      width="640px"
      :close-on-click-modal="false"
    >
      <div class="reprice-list">
        <div v-for="(form, index) in repriceForms" :key="index" class="reprice-row">
          <img v-if="getImage(form.row)" :src="getImage(form.row)" class="reprice-thumb" />
          <div class="reprice-name">{{ form.row.market_name || form.row.id }}</div>
          <div class="reprice-fields">
            <el-input
              v-for="field in currentTab.reprice?.fields || []"
              :key="field.key"
              v-model="form[field.key]"
              :placeholder="field.label"
              size="small"
              class="reprice-input"
            >
              <template #prepend>{{ field.label }}</template>
            </el-input>
          </div>
        </div>
      </div>
      <template #footer>
        <el-button @click="repriceVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="confirmReprice">确定</el-button>
      </template>
    </el-dialog>
  </div>
</template>


<script>
import { useOnSaleIGXE } from './useOnSaleIGXE.js'

export default {
  name: 'OnSaleIGXE',
  setup() {
    return useOnSaleIGXE()
  }
}
</script>

<style scoped src="./styles.css"></style>
