<template>
  <article v-if="q" class="reading">
    <nav class="crumbs" aria-label="面包屑">
      {{ store.categoryTitle(q.category) }}<span class="sep">/</span>{{ q.subCategory }}
    </nav>

    <div class="q-meta">
      <span class="badge qno">{{ QUESTION_NO[q.id] }}</span>
      <span class="badge" :class="FREQ_CLASS[q.frequency] || ''">{{ FREQUENCY[q.frequency]?.short || q.frequency }}</span>
      <span v-if="store.statusOf(q.id) !== 'new'" class="badge" :class="STATUS_BADGE[store.statusOf(q.id)]">
        {{ STATUS[store.statusOf(q.id)]?.label }}
      </span>
      <span v-for="t in q.tags" :key="t" class="tag">{{ t }}</span>
    </div>

    <h1 class="q-title">{{ q.title }}</h1>

    <TldrCard v-if="!locked" :text="q.tldr" />

    <div v-if="locked" class="reveal-box">
      <Icon name="book-open" :size="20" class="rb-icon" />
      <p class="rb-text">答案已隐藏，先自己复述一遍</p>
      <button class="btn primary" @click="revealed = true">展开标准答案</button>
      <p class="hint muted">按 <span class="kbd">空格</span> 也可展开</p>
    </div>

    <template v-else>
      <section class="sec" aria-label="标准答案">
        <h2 class="sec-h">标准答案</h2>
        <AnswerBlock :points="q.standardAnswer" />
      </section>

      <section v-if="q.deepDive?.length" class="sec" aria-label="深入原理">
        <h2 class="sec-h">深入原理</h2>
        <DeepDive :blocks="q.deepDive" />
      </section>

      <section v-if="q.codeExample" class="sec" aria-label="代码示例">
        <h2 class="sec-h">代码示例</h2>
        <CodeBlock
          :code="q.codeExample.code"
          :lang="q.codeExample.lang || 'python'"
          :title="q.codeExample.title || ''"
          :editable="false"
          :runnable="false"
        />
      </section>
    </template>

    <section v-if="q.followUps?.length" class="sec" aria-label="连环追问">
      <h2 class="sec-h">连环追问</h2>
      <FollowUpList :items="q.followUps" :show-answers="!locked" />
    </section>

    <MarkButtons :qid="q.id" :locked="locked" @marked="onMarked" />

    <nav class="qnav" aria-label="上一题 / 下一题">
      <RouterLink v-if="nb.prev" class="btn" :to="`/q/${nb.prev.id}`">
        <Icon name="chevron-right" :size="13" style="transform: rotate(180deg)" />
        <span class="qn-text">{{ QUESTION_NO[nb.prev.id] }} {{ nb.prev.title }}</span>
      </RouterLink>
      <span v-else />
      <RouterLink v-if="nb.next" class="btn" :to="`/q/${nb.next.id}`">
        <span class="qn-text">{{ QUESTION_NO[nb.next.id] }} {{ nb.next.title }}</span>
        <Icon name="chevron-right" :size="13" />
      </RouterLink>
    </nav>
  </article>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import TldrCard from '../components/TldrCard.vue'
import AnswerBlock from '../components/AnswerBlock.vue'
import DeepDive from '../components/DeepDive.vue'
import FollowUpList from '../components/FollowUpList.vue'
import MarkButtons from '../components/MarkButtons.vue'
import CodeBlock from '../components/CodeBlock.vue'
import Icon from '../components/Icon.vue'
import { questionById, neighbors, QUESTION_NO, FREQUENCY, STATUS } from '../data/bank/index.js'
import { useReviewStore } from '../stores/review.js'
import { showToast } from '../utils/feedback.js'

const route = useRoute()
const router = useRouter()
const store = useReviewStore()

const FREQ_CLASS = { high: 'primary', medium: '', low: '' }
const STATUS_BADGE = { new: '', fuzzy: 'warning', known: 'success' }

const q = computed(() => questionById[route.params.id] || null)
const nb = computed(() => (q.value ? neighbors(q.value.id) : { prev: null, next: null }))

/* 背诵模式且未展开答案时，答案区收起、打卡锁定 */
const revealed = ref(false)
const locked = computed(() => store.mode === 'recite' && !revealed.value)

watch([() => route.params.id, () => store.mode], () => (revealed.value = false))

/* 未知 id 回首页 */
watch(
  q,
  (v) => {
    if (!v) router.replace('/')
  },
  { immediate: true },
)

function onSpace(event) {
  if (!locked.value || (event.code !== 'Space' && event.key !== ' ')) return
  const t = event.target
  if (t instanceof HTMLElement && t.closest('input, textarea, select')) return
  event.preventDefault()
  revealed.value = true
}

onMounted(() => window.addEventListener('keydown', onSpace))
onBeforeUnmount(() => window.removeEventListener('keydown', onSpace))

function onMarked(status) {
  showToast(`已标记「${STATUS[status]?.label || status}」`)
  if (store.mode !== 'recite' || !q.value) return
  const nextQ = store.nextTodo(q.value.id)
  if (nextQ) router.push(`/q/${nextQ.id}`)
  else showToast('题库已全部掌握，恭喜毕业！')
}
</script>
