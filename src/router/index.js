import { createRouter, createWebHashHistory } from 'vue-router'
import { questionById } from '../data/bank/index.js'

const routes = [
  { path: '/', name: 'home', component: () => import('../views/HomeView.vue'), meta: { title: '题库总览' } },
  { path: '/q/:id', name: 'question', component: () => import('../views/QuestionView.vue'), meta: { title: '八股题' } },
  { path: '/:pathMatch(.*)*', redirect: '/' },
]

const router = createRouter({
  history: createWebHashHistory(),
  routes,
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) return savedPosition
    return { top: 0 }
  },
})

router.afterEach((to) => {
  const brand = '八股速记'
  const q = to.name === 'question' ? questionById[to.params.id] : null
  const title = q ? q.title : to.meta.title || brand
  document.title = `${title} · ${brand}`
})

export default router
