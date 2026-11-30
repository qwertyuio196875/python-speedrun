<template>
  <div class="app">
    <a class="skip-link" href="#main-content">跳到正文</a>

    <TopBar @toggle-nav="toggleNav" @open-search="searchOpen = true" />

    <div class="layout">
      <aside class="side" :class="{ collapsed: store.navCollapsed }" aria-label="题库导航">
        <SideTree />
      </aside>

      <main id="main-content" class="main" tabindex="-1">
        <RouterView />
        <footer class="site-foot">
          <span>© 2026 八股速记 · Python 后端 &amp; AI Agent 面试题库</span>
          <span class="muted">复习进度保存在本地浏览器 · 最近更新 2026-11</span>
        </footer>
      </main>
    </div>

    <Transition name="drawer">
      <div v-if="drawerOpen" class="drawer-mask" @click="drawerOpen = false">
        <aside class="drawer" role="dialog" aria-modal="true" aria-label="题库导航" @click.stop>
          <SideTree @navigate="drawerOpen = false" />
        </aside>
      </div>
    </Transition>

    <SearchModal :open="searchOpen" @close="searchOpen = false" />
    <ToastStack />
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import TopBar from './components/TopBar.vue'
import SideTree from './components/SideTree.vue'
import SearchModal from './components/SearchModal.vue'
import ToastStack from './components/ToastStack.vue'
import { useReviewStore } from './stores/review.js'

const store = useReviewStore()
const drawerOpen = ref(false)
const searchOpen = ref(false)

/* ============ 主题：store.theme ('light' | 'dark') 同步到 html.dark ============ */
function applyTheme(theme) {
  document.documentElement.classList.toggle('dark', theme === 'dark')
  document.documentElement.style.colorScheme = theme === 'dark' ? 'dark' : 'light'
}

watch(() => store.theme, applyTheme, { immediate: true })

/* 折叠按钮：窄屏开抽屉，宽屏折叠侧栏 */
function toggleNav() {
  if (window.innerWidth <= 900) drawerOpen.value = true
  else store.setNavCollapsed(!store.navCollapsed)
}

/* ============ 全局快捷键 ============ */
function onKeydown(event) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    searchOpen.value = !searchOpen.value
    return
  }
  if (event.key === 'Escape') {
    drawerOpen.value = false
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<style scoped>
.app {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.layout {
  display: flex;
  align-items: flex-start;
  flex: 1;
  min-height: 0;
}

.side {
  width: var(--sidebar-w);
  flex-shrink: 0;
  position: sticky;
  top: var(--header-h);
  height: calc(100vh - var(--header-h));
  overflow: hidden;
  border-right: 1px solid var(--border);
  transition: width 0.18s ease;
}

.side.collapsed {
  width: 0;
  border-right: 0;
}

.main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  min-height: calc(100vh - var(--header-h));
}

.main:focus {
  outline: none;
}

.site-foot {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 14px 26px 22px;
  font-size: 12px;
  color: var(--muted);
  border-top: 1px solid var(--border);
  max-width: 960px;
  margin: 0 auto;
  width: 100%;
}

/* 跳到正文 */
.skip-link {
  position: fixed;
  top: 8px;
  left: 8px;
  z-index: 120;
  padding: 8px 16px;
  border-radius: var(--radius-sm);
  background: var(--primary);
  color: #fff;
  font-size: 13.5px;
  transform: translateY(-200%);
  transition: transform 0.16s ease;
}

.skip-link:focus-visible {
  transform: translateY(0);
  color: #fff;
}

/* 移动端抽屉 */
.drawer-mask {
  position: fixed;
  inset: 0;
  z-index: 80;
  background: rgba(8, 12, 20, 0.5);
  display: flex;
  transition: opacity 0.18s ease;
}

.drawer {
  width: min(84vw, var(--sidebar-w));
  height: 100%;
  background: var(--surface);
  box-shadow: var(--shadow-md);
  transform: translateX(0);
  transition: transform 0.2s ease;
}

.drawer-enter-from,
.drawer-leave-to {
  opacity: 0;
}

.drawer-enter-from .drawer,
.drawer-leave-to .drawer {
  transform: translateX(-100%);
}

@media (max-width: 900px) {
  .side {
    display: none;
  }
}
</style>
