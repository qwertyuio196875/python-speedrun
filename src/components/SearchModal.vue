<template>
  <Transition name="modal">
    <div v-if="open" class="modal-mask" @click.self="close">
      <div class="modal card" role="dialog" aria-modal="true" aria-label="搜索题目">
        <div class="modal-input-row">
          <Icon name="search" :size="15" />
          <input
            ref="inputRef"
            v-model="kw"
            type="text"
            placeholder="搜索标题、标签或正文…"
            aria-label="搜索关键词"
            autocomplete="off"
            @keydown.down.prevent="move(1)"
            @keydown.up.prevent="move(-1)"
            @keydown.enter.prevent="go()"
            @keydown.esc.prevent="close()"
          />
          <button class="icon-btn" aria-label="关闭搜索" @click="close">
            <Icon name="x" :size="14" />
          </button>
        </div>

        <ul v-if="results.length" class="s-list" role="listbox" aria-label="搜索结果">
          <li
            v-for="(r, i) in results"
            :key="r.id"
            role="option"
            :aria-selected="i === active"
            :class="{ on: i === active }"
            @click="go(r)"
            @mouseenter="active = i"
          >
            <span class="s-no mono">{{ QUESTION_NO[r.id] }}</span>
            <span class="s-title">{{ r.title }}</span>
            <span class="s-path">{{ store.categoryTitle(r.category) }} / {{ r.subCategory }}</span>
          </li>
        </ul>
        <p v-else-if="kw.trim()" class="s-tip muted">没有匹配「{{ kw.trim() }}」的题目，换个关键词试试</p>
        <p v-else class="s-tip muted">输入关键词，检索标题、标签与正文</p>

        <div class="s-foot">
          <span>↑ ↓ 选择</span>
          <span>Enter 跳转</span>
          <span>Esc 关闭</span>
        </div>
      </div>
    </div>
  </Transition>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import Icon from './Icon.vue'
import { useReviewStore } from '../stores/review.js'
import { QUESTION_NO } from '../data/bank/index.js'

const props = defineProps({ open: { type: Boolean, default: false } })
const emit = defineEmits(['close'])

const store = useReviewStore()
const router = useRouter()

const kw = ref('')
const active = ref(0)
const inputRef = ref(null)
const results = computed(() => store.search(kw.value))

watch(() => props.open, async (v) => {
  if (v) {
    await nextTick()
    inputRef.value?.focus()
  }
})
watch(kw, () => (active.value = 0))
watch(active, async () => {
  await nextTick()
  document.querySelectorAll('.s-list li')[active.value]?.scrollIntoView({ block: 'nearest' })
})

function move(delta) {
  if (!results.value.length) return
  active.value = (active.value + delta + results.value.length) % results.value.length
}

function go(hit) {
  const target = hit || results.value[active.value]
  if (!target) return
  router.push(`/q/${target.id}`)
  close()
}

function close() {
  emit('close')
}
</script>

<style scoped>
.modal-enter-active,
.modal-leave-active {
  transition: opacity 0.16s ease;
}

.modal-enter-from,
.modal-leave-to {
  opacity: 0;
}
</style>
