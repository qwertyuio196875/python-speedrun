<template>
  <div class="mark-row" role="group" aria-label="掌握状态打卡">
    <button
      v-for="opt in OPTIONS"
      :key="opt.key"
      class="btn"
      :class="[activeClass(opt.key), { 'btn-locked': locked }]"
      :disabled="locked"
      :aria-label="`标记为${opt.label}`"
      :aria-pressed="current === opt.key"
      @click="pick(opt.key)"
    >
      {{ opt.label }}
    </button>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useReviewStore } from '../stores/review.js'
import { STATUS } from '../data/bank/index.js'

const props = defineProps({
  qid: { type: String, required: true },
  /** 背诵模式未展开答案时锁定打卡 */
  locked: { type: Boolean, default: false },
})
const emit = defineEmits(['marked'])

const store = useReviewStore()
const OPTIONS = [
  { key: 'new', label: '未掌握' },
  { key: 'fuzzy', label: STATUS.fuzzy.label },
  { key: 'known', label: STATUS.known.label },
]

const current = computed(() => store.statusOf(props.qid))
const activeClass = (key) =>
  current.value === key ? (key === 'known' ? 'known-active' : key === 'fuzzy' ? 'fuzzy-active' : '') : ''

function pick(key) {
  store.mark(props.qid, key)
  emit('marked', key)
}
</script>

<style scoped>
.btn-locked {
  opacity: 0.55;
}
</style>
