/**
 * 误君在脑海里放烟花 — 自定义主题入口
 * theme-without-fonts：系统中文栈 + 本地 FiraCode；无 Giscus / TDesign。
 */
import Theme from 'vitepress/theme-without-fonts'
import Layout from './Layout.vue'
import CategoryList from './components/CategoryList.vue'
import HubTopicList from './components/HubTopicList.vue'
import IndustryDirectory from './components/IndustryDirectory.vue'
import LatestWeeklyRedirect from './components/LatestWeeklyRedirect.vue'
import ResearchCount from './components/ResearchCount.vue'
import ResearchDirectory from './components/ResearchDirectory.vue'
import ResearchDesk from './components/ResearchDesk.vue'
import SiteMasthead from './components/SiteMasthead.vue'
import TopicShelf from './components/TopicShelf.vue'
import VideoShelf from './components/VideoShelf.vue'
import ArchiveIndex from './components/ArchiveIndex.vue'
import WeeklyEntry from './components/WeeklyEntry.vue'
import StandaloneHtml from './components/StandaloneHtml.vue'
import JumpToStandalone from './components/JumpToStandalone.vue'
import WeeklyEvents from './components/WeeklyEvents.vue'
import WeeklyEventYear from './components/WeeklyEventYear.vue'
import type { EnhanceAppContext } from 'vitepress'
import { hrefWithSiteBase, isStandaloneHtmlPath } from './href-with-base'
import './style.css'

export default {
  extends: Theme,
  Layout,
  enhanceApp({ app, router, siteData }: EnhanceAppContext) {
    app.component('CategoryList', CategoryList)
    app.component('HubTopicList', HubTopicList)
    app.component('IndustryDirectory', IndustryDirectory)
    app.component('LatestWeeklyRedirect', LatestWeeklyRedirect)
    app.component('ResearchCount', ResearchCount)
    app.component('ResearchDirectory', ResearchDirectory)
    app.component('ResearchDesk', ResearchDesk)
    app.component('SiteMasthead', SiteMasthead)
    app.component('TopicShelf', TopicShelf)
    app.component('VideoShelf', VideoShelf)
    app.component('ArchiveIndex', ArchiveIndex)
    app.component('WeeklyEntry', WeeklyEntry)
    app.component('StandaloneHtml', StandaloneHtml)
    app.component('JumpToStandalone', JumpToStandalone)
    app.component('WeeklyEvents', WeeklyEvents)
    app.component('WeeklyEventYear', WeeklyEventYear)
    const originalGo = router.go.bind(router)
    router.go = (href?: string) => {
      if (!href) return originalGo(href)
      return originalGo(hrefWithSiteBase(href, siteData.value.base || '/'))
    }
    const previousBefore = router.onBeforeRouteChange
    router.onBeforeRouteChange = async (to) => {
      const base = siteData.value.base || '/'
      if (typeof window !== 'undefined' && isStandaloneHtmlPath(to, base)) {
        window.location.assign(hrefWithSiteBase(to, base))
        return false
      }
      return previousBefore?.(to)
    }
  },
}
