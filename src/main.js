import { createApp } from 'vue'
import { createPinia } from 'pinia'
import './styles/app.css'
import App from './App.vue'
import router from './router/index.js'
import { useReviewStore, persistReview } from './stores/review.js'

const app = createApp(App)

app.use(createPinia())
app.use(router)

// 复习状态订阅：必须在 pinia 安装后、挂载前建立
persistReview(useReviewStore())

app.mount('#app')
