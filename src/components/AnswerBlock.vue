<template>
  <div>
    <div v-for="(p, i) in points" :key="i" class="pt">
      <span class="pt-no">{{ String(i + 1).padStart(2, '0') }}</span>
      <div>
        <div class="pt-point"><RichText :text="p.point" /></div>
        <div class="pt-detail"><RichText :text="p.detail" /></div>
      </div>
    </div>
  </div>
</template>

<script setup>
import RichText from './RichText.vue'

defineProps({
  points: { type: Array, default: () => [] },
})
</script>
