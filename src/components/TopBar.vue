<template>
  <header class="topbar">
    <div class="tb-left">
      <button class="icon-btn" aria-label="折叠或展开导航栏" @click="$emit('toggle-nav')">
        <Icon :name="store.navCollapsed ? 'chevrons-right' : 'chevrons-left'" :size="16" />
      </button>
      <RouterLink to="/" class="brand">
        <span class="brand-mark">背</span>
        <span class="brand-name">八股速记</span>
      </RouterLink>
    </div>

    <button class="search-trigger" aria-label="打开全局搜索" @click="$emit('open-search')">
      <Icon name="search" :size="14" />
      <span class="st-text">搜索题目 / 标签 / 正文…</span>
      <kbd>{{ kbdHint }}</kbd>
    </button>

    <div class="tb-right">
      <div class="seg" role="group" aria-label="阅读模式切换">
        <button
          v-for="m in MODES"
          :key="m.key"
          :class="{ on: store.mode === m.key }"
          :aria-pressed="store.mode === m.key"
          @click="store.setMode(m.key)"
        >
          {{ m.label }}
        </button>
      </div>

      <RouterLink to="/" class="stat" aria-label="复习进度统计">
        <span class="stat-text">已掌握 {{ store.knownCount }}/{{ store.totalCount }}</span>
        <span class="progress-track thin" role="progressbar" :aria-valuenow="store.percent" aria-valuemin="0" aria-valuemax="100">
          <span class="progress-fill" :style="{ width: store.percent + '%' }" />
        </span>
      </RouterLink>

      <button
        class="icon-btn"
        :aria-label="store.theme === 'dark' ? '切换到浅色主题' : '切换到深色主题'"
        @click="store.setTheme(store.theme === 'dark' ? 'light' : 'dark')"
      >
        <Icon :name="store.theme === 'dark' ? 'sun' : 'moon'" :size="16" />
      </button>
    </div>
  </header>
</template>

<script setup>
import Icon from './Icon.vue'
import { useReviewStore } from '../stores/review.js'

defineEmits(['toggle-nav', 'open-search'])

const store = useReviewStore()
const MODES = [
  { key: 'read', label: '速查' },
  { key: 'recite', label: '背诵' },
]
const kbdHint = /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘K' : 'Ctrl K'
</script>
