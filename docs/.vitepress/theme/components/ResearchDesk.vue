<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { withBase } from 'vitepress'
import { data } from '../../research-reports.data.mjs'

interface ReportPage {
  text: string
  href: string
}
interface Report {
  slug: string
  company: string
  code: string
  industry: string
  stance: string
  tone: string
  priceDate: string
  updatedAt: string
  updatedDate: string
  finalPrice: string
  priceUnit: string
  marketCap: string
  capUnit: string
  thesis: string
  pages: ReportPage[]
  valuation: Valuation | null
}
interface ValTier {
  key: string
  name: string
  aside: string
  profit: string
  hit: boolean
  rows: [string, string][]
}
interface Valuation {
  pe: string
  pb: string
  dividend: string
  rewrite: string
  head: string
  zeroGrowth: string
  ruler: { floor: number; likelyLeft: number; likelyWidth: number; bestLeft: number; bestWidth: number; now: number }
  tiers: ValTier[]
}
interface Item {
  kind: string
  priceDate: string
  updatedAt: string
  updatedDate: string
  finalPrice: string
  priceUnit: string
  marketCap: string
  capUnit: string
  title: string
  slug: string
  code: string
  industry: string
  stance: string
  tone: string
  thesis: string
  pages: ReportPage[]
  valuation: Valuation | null
}

withDefaults(defineProps<{ title?: string }>(), { title: '' })

const reports = (data.reports || []) as Report[]

// 顺序由 research-reports.mjs 的 sortReports 在构建期定好（更新时间降序）；并入别的来源时按同一口径排序
const items: Item[] = reports
  .map((r) => ({
    kind: '研报',
    priceDate: r.priceDate,
    updatedAt: r.updatedAt,
    updatedDate: r.updatedDate,
    finalPrice: r.finalPrice,
    priceUnit: r.priceUnit,
    marketCap: r.marketCap,
    capUnit: r.capUnit,
    title: r.company,
    slug: r.slug,
    code: r.code,
    industry: r.industry,
    stance: r.stance,
    tone: r.tone,
    thesis: r.thesis,
    pages: r.pages,
    valuation: r.valuation,
  }))

const industries = (() => {
  const count = new Map<string, number>()
  items.forEach((i) => count.set(i.industry, (count.get(i.industry) || 0) + 1))
  return [...count.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh'))
    .map(([name, total]) => ({ name, total }))
})()

const mounted = ref(false)
const selected = ref('')

const shown = computed(() => (selected.value ? items.filter((i) => i.industry === selected.value) : items))

function pick(industry: string) {
  selected.value = industry
  const url = new URL(window.location.href)
  if (industry) url.searchParams.set('industry', industry)
  else url.searchParams.delete('industry')
  window.history.replaceState(window.history.state, '', url.toString())
}

// 行业标签是普通链接（无 JS 时打开 ?industry= 仍是完整列表）；挂载后拦截点击，等同点筛选条
function onTag(event: MouseEvent, industry: string) {
  if (!mounted.value || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
  event.preventDefault()
  pick(industry)
}

onMounted(() => {
  const wanted = new URLSearchParams(window.location.search).get('industry') || ''
  if (wanted && industries.some((i) => i.name === wanted)) selected.value = wanted
  mounted.value = true
})

const reportHref = (slug: string, file: string) => withBase(`/html/${slug}/${file}`)
const tagHref = (industry: string) => `?industry=${encodeURIComponent(industry)}`
const pad2 = (n: number) => String(n).padStart(2, '0')
// 底栏列数（宽屏）：≤7 页一行排满；更多页时按尽量均匀的行数换行（8→4、9→5、12→6）
const tocCols = (n: number) => (n <= 7 ? n : Math.ceil(n / Math.ceil(n / 6)))
</script>

<template>
  <div class="research-desk-root">
    <div class="sec-head">
      <h1 v-if="title">{{ title }}</h1>
      <h2 v-else>研报</h2>
      <span class="count">{{ items.length }}</span>
      <div v-if="mounted" class="filters" role="group" aria-label="按行业筛选">
        <span class="label">按行业</span>
        <button
          type="button"
          data-filter=""
          :class="{ 'is-active': selected === '' }"
          :aria-pressed="selected === ''"
          @click="pick('')"
        >全部<sup>{{ items.length }}</sup></button>
        <button
          v-for="item in industries"
          :key="item.name"
          type="button"
          :data-filter="item.name"
          :class="{ 'is-active': selected === item.name }"
          :aria-pressed="selected === item.name"
          @click="pick(item.name)"
        >{{ item.name }}<sup>{{ item.total }}</sup></button>
      </div>
    </div>

    <div class="research-desk__list">
      <article
        v-for="r in shown"
        :key="r.slug"
        class="research-desk__entry"
        :class="`is-${r.tone}`"
        data-row="report"
        :data-kind="r.kind"
        :data-industry="r.industry"
      >
        <header class="research-desk__head">
          <div class="research-desk__meta">
            <a class="ind" :href="tagHref(r.industry)" @click="onTag($event, r.industry)">{{ r.industry }}</a>
            <span v-if="r.updatedAt" class="date"><span class="sep" aria-hidden="true">/</span> 更新 <time :datetime="r.updatedAt">{{ r.updatedDate }}</time></span>
            <span class="date"><span class="sep" aria-hidden="true">/</span> 收盘价 <time :datetime="r.priceDate">{{ r.priceDate }}</time></span>
          </div>
          <span class="stance" :class="`stance--${r.tone}`"><i class="dot" aria-hidden="true"></i>{{ r.stance }}</span>
        </header>
        <div class="research-desk__body">
          <div class="research-desk__main">
            <div class="research-desk__title">
              <h3><a :href="reportHref(r.slug, 'index.html')">{{ r.title }}</a></h3>
              <span class="code">{{ r.code }}</span>
              <span class="read-cue" aria-hidden="true">读研报 →</span>
            </div>
            <p class="judge">{{ r.thesis }}</p>
          </div>
          <dl class="research-desk__metrics">
            <div class="metric"><dt>{{ r.valuation ? '收盘价' : '终审价' }}</dt><dd>{{ r.finalPrice }}<small>{{ r.priceUnit }}</small></dd></div>
            <div class="metric"><dt>总市值</dt><dd>{{ r.marketCap }}<small>{{ r.capUnit }}</small></dd></div>
            <div v-if="r.valuation && (r.valuation.pe !== '—' || r.valuation.pb !== '—' || r.valuation.dividend || r.valuation.rewrite)" class="sub-line">
              <template v-if="r.valuation.pe !== '—'">PE(TTM) <b>{{ r.valuation.pe }}</b> · PB <b>{{ r.valuation.pb }}</b><br /></template>
              <template v-else-if="r.valuation.pb !== '—'">PB <b>{{ r.valuation.pb }}</b><br /></template>
              <template v-if="r.valuation.dividend">股息 <b>{{ r.valuation.dividend }}</b></template>
              <template v-if="r.valuation.rewrite"> · 改写 <b>{{ r.valuation.rewrite }}</b></template>
            </div>
          </dl>
        </div>
        <section v-if="r.valuation" class="research-desk__val" aria-label="估值坐标与三档情景对照">
          <div class="val-head">
            <span>{{ r.valuation.head }}</span>
            <span v-if="r.valuation.zeroGrowth" class="meta-r">零增长现价回报 {{ r.valuation.zeroGrowth }}</span>
          </div>
          <div class="val-ruler">
            <div class="line"></div>
            <div class="d-floor" :style="{ left: r.valuation.ruler.floor + '%' }"></div>
            <div class="b-likely" :style="{ left: r.valuation.ruler.likelyLeft + '%', width: r.valuation.ruler.likelyWidth + '%' }"></div>
            <div class="b-best" :style="{ left: r.valuation.ruler.bestLeft + '%', width: r.valuation.ruler.bestWidth + '%' }"></div>
            <div class="p-now" :style="{ left: r.valuation.ruler.now + '%' }"></div>
          </div>
          <div class="val-grid">
            <div v-for="tier in r.valuation.tiers" :key="tier.key" class="val-tier" :class="{ 'is-hit': tier.hit }">
              <div class="val-tier__top"><b>{{ tier.name }}</b><span :class="{ 'val-hit-pill': tier.aside === '现价落点' }">{{ tier.aside }}</span></div>
              <div class="val-tier__profit">{{ tier.profit }}<small>亿元/年</small></div>
              <div v-for="(row, i) in tier.rows" :key="tier.key + i" class="val-row" :class="{ 'is-ret': i === tier.rows.length - 1 }">
                <span>{{ row[0] }}</span><span class="v">{{ row[1] }}</span>
              </div>
            </div>
          </div>
        </section>
        <nav class="research-desk__toc" aria-label="各页直达" :style="{ '--toc-cols': tocCols(r.pages.length) }">
          <a v-for="(p, n) in r.pages" :key="p.href" :href="reportHref(r.slug, p.href)" :title="p.text"><span>{{ pad2(n + 1) }}</span>{{ p.text }}</a>
        </nav>
      </article>
      <p v-if="!items.length" class="research-desk__empty">暂无</p>
      <p v-else-if="!shown.length" class="research-desk__empty">该行业暂无</p>
    </div>
  </div>
</template>
