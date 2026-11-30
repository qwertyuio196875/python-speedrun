<template>
  <div class="side-inner">
    <div class="chips" role="group" aria-label="题目过滤">
      <button
        v-for="f in FILTERS"
        :key="f.key"
        class="chip"
        :class="{ on: store.filter === f.key }"
        :aria-pressed="store.filter === f.key"
        @click="store.setFilter(f.key)"
      >
        {{ f.label }}
      </button>
    </div>

    <nav aria-label="分类导航">
      <div v-for="cat in store.visibleCategories" :key="cat.id" class="cat-block">
        <div class="cat-head">
          <span class="cat-no mono">{{ cat.no }}</span>
          <span>{{ cat.title }}</span>
          <span class="cat-meta">{{ stats[cat.id]?.known ?? 0 }}/{{ stats[cat.id]?.total ?? 0 }}</span>
        </div>
        <div class="cat-bar" :title="`已掌握 ${stats[cat.id]?.percent ?? 0}%`">
          <i :style="{ width: (stats[cat.id]?.percent ?? 0) + '%' }" />
        </div>

        <div v-for="sub in cat.subCategories" :key="sub.title">
          <button
            class="sub-head"
            :aria-expanded="String(isOpen(cat.id, sub.title))"
            @click="toggle(cat.id, sub.title)"
          >
            <Icon :name="isOpen(cat.id, sub.title) ? 'chevron-down' : 'chevron-right'" :size="12" />
            <span>{{ sub.title }}</span>
            <span class="sub-count">{{ sub.items.length }}</span>
          </button>
          <ul v-show="isOpen(cat.id, sub.title)" class="sub-list">
            <li v-for="q in sub.items" :key="q.id">
              <RouterLink
                class="q-link"
                :class="{ on: q.id === currentId }"
                :to="`/q/${q.id}`"
                @click="$emit('navigate')"
              >
                <span class="dot" :class="store.statusOf(q.id)" />
                <span class="qno mono">{{ QUESTION_NO[q.id] }}</span>
                <span class="qtxt">{{ q.title }}</span>
              </RouterLink>
            </li>
          </ul>
        </div>
      </div>

      <p v-if="!store.visibleCategories.length" class="side-empty muted">
        当前过滤条件下没有题目，换个过滤试试
      </p>
    </nav>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import Icon from './Icon.vue'
import { useReviewStore } from '../stores/review.js'
import { QUESTION_NO } from '../data/bank/index.js'

defineEmits(['navigate'])

const store = useReviewStore()
const route = useRoute()
const currentId = computed(() => route.params.id)
const stats = computed(() => store.categoryStats)

const FILTERS = [
  { key: 'all', label: '全部' },
  { key: 'todo', label: '待复习' },
  { key: 'known', label: '已掌握' },
]

/* 子类折叠：默认展开，记录被手动折叠的 key */
const collapsed = ref(new Set())
const key = (cat, sub) => `${cat}|${sub}`
const isOpen = (cat, sub) => !collapsed.value.has(key(cat, sub))
function toggle(cat, sub) {
  const k = key(cat, sub)
  const next = new Set(collapsed.value)
  next.has(k) ? next.delete(k) : next.add(k)
  collapsed.value = next
}

/* 跳转到某题时，保证它所在的子类是展开的 */
watch(
  currentId,
  (id) => {
    if (!id) return
    for (const cat of store.visibleCategories) {
      const sub = cat.subCategories.find((s) => s.items.some((i) => i.id === id))
      if (sub) {
        collapsed.value.delete(key(cat.id, sub.title))
        return
      }
    }
  },
  { immediate: true },
)
</script>
