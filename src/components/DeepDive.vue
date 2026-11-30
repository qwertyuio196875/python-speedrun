<template>
  <div>
    <div v-for="(block, i) in blocks" :key="i" class="dd-block">
      <h3 class="dd-h">{{ block.heading }}</h3>
      <p v-for="(para, j) in block.paragraphs || []" :key="j" class="dd-p">
        <RichText :text="para" />
      </p>
      <div v-if="block.table" class="table-wrap">
        <table class="dk">
          <thead>
            <tr>
              <th v-for="col in block.table.columns" :key="col">{{ col }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, r) in block.table.rows" :key="r">
              <td v-for="(cell, c) in row" :key="c"><RichText :text="String(cell ?? '')" /></td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>

<script setup>
import RichText from './RichText.vue'

defineProps({
  blocks: { type: Array, default: () => [] },
})
</script>
