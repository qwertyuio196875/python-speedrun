<template>
  <div class="home">
    <section class="hero card">
      <div>
        <h1>Python 后端 &amp; AI Agent 八股速记</h1>
        <p class="hero-sub muted">
          共 {{ store.totalCount }} 题 · 已掌握 {{ store.knownCount }} · 模糊 {{ store.fuzzyCount || 0 }} · 待复习 {{ store.todoCount }}
          <template v-if="!store.totalCount">（题库编写中，稍后来刷）</template>
        </p>
        <div class="progress-track" role="progressbar" :aria-valuenow="store.percent" aria-valuemin="0" aria-valuemax="100">
          <span class="progress-fill" :style="{ width: store.percent + '%' }" />
        </div>
      </div>
      <div class="hero-actions">
        <RouterLink v-if="nextQuestion" class="btn primary" :to="`/q/${nextQuestion.id}`">
          {{ QUESTION_NO[nextQuestion.id] ? '继续复习 · ' + QUESTION_NO[nextQuestion.id] : '继续复习' }}
        </RouterLink>
        <button v-else-if="store.totalCount" class="btn success" disabled>全部已掌握</button>
        <span v-else class="badge">内容筹备中</span>
      </div>
    </section>

    <h2 class="home-h">分类板块</h2>
    <div class="cat-grid">
      <component
        :is="firstOf(cat) ? 'RouterLink' : 'div'"
        v-for="cat in CATEGORIES"
        :key="cat.id"
        class="cat-card card"
        :class="{ empty: !firstOf(cat) }"
        :to="firstOf(cat) ? `/q/${firstOf(cat).id}` : undefined"
      >
        <div class="cc-head">
          <span class="cc-no">{{ cat.no }}</span>
          <span class="cc-title">{{ cat.title }}</span>
          <Icon class="cc-icon" :name="cat.icon" :size="16" />
        </div>
        <p class="cc-blurb">{{ cat.blurb }}</p>
        <div class="cc-foot">
          <template v-if="firstOf(cat)">
            <span class="progress-track"><span class="progress-fill" :style="{ width: (stats[cat.id]?.percent || 0) + '%' }" /></span>
            <span class="mono">{{ stats[cat.id]?.known || 0 }}/{{ stats[cat.id]?.total || 0 }} 题</span>
          </template>
          <span v-else class="badge">编写中</span>
        </div>
      </component>
    </div>

    <template v-if="highFreq.length">
      <h2 class="home-h">高频必背</h2>
      <div class="freq-list">
        <RouterLink v-for="q in highFreq" :key="q.id" class="freq-link" :to="`/q/${q.id}`">
          <span class="qno mono">{{ QUESTION_NO[q.id] }}</span>
          <span class="fl-title">{{ q.title }}</span>
        </RouterLink>
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import Icon from '../components/Icon.vue'
import { CATEGORIES, QUESTIONS, QUESTION_NO } from '../data/bank/index.js'
import { useReviewStore } from '../stores/review.js'

const store = useReviewStore()
const stats = computed(() => store.categoryStats)
const nextQuestion = computed(() => QUESTIONS.find((q) => store.statusOf(q.id) !== 'known') || null)
const highFreq = computed(() => QUESTIONS.filter((q) => q.frequency === 'high').slice(0, 8))
const firstOf = (cat) => QUESTIONS.find((q) => q.category === cat.id) || null
</script>
