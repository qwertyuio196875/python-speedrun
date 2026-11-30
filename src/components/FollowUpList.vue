<template>
  <div>
    <!-- 背诵模式未展开时只列问题，展开后逐条可折叠 -->
    <template v-if="showAnswers">
      <details v-for="(f, i) in items" :key="i" class="fu-item">
        <summary>
          <span class="fu-icon">Q{{ i + 1 }}</span>
          <span>{{ f.question }}</span>
          <Icon name="chevron-right" :size="13" class="chev" />
        </summary>
        <div class="fu-a"><RichText :text="f.answer" /></div>
      </details>
    </template>
    <template v-else>
      <div v-for="(f, i) in items" :key="i" class="fu-q-plain">
        <span class="pt-no">{{ i + 1 }}</span>
        <span>{{ f.question }}</span>
      </div>
    </template>
  </div>
</template>

<script setup>
import RichText from './RichText.vue'
import Icon from './Icon.vue'

defineProps({
  items: { type: Array, default: () => [] },
  showAnswers: { type: Boolean, default: true },
})
</script>
