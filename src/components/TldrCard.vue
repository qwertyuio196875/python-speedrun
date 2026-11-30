<template>
  <aside class="tldr" aria-label="一句话理解">
    <div class="tldr-label">一句话理解</div>
    <div class="tldr-text"><RichText :text="text" /></div>
  </aside>
</template>

<script setup>
import RichText from './RichText.vue'

defineProps({
  text: { type: String, default: '' },
})
</script>
