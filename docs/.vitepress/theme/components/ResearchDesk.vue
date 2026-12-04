<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { withBase } from 'vitepress'
import { data } from '../../research-reports.data.mjs'

interface ReportPage {
  text: string
  href: string
}
interface AnchorItem {
  k: string
  v: string
  d: string
}
interface DualListing {
  hkCode: string
  hkPrice: string
  hkMarketCap: string
  premiumPct: number
  premiumText: string
  premiumNote: string
  hkCloseYuan: number | null
  hkImpliedYi: string
}
interface ValTier {
  key: string
  name: string
  hit: boolean
  posNote: string
  profit: string
  profitSub: string
  coordPrice: string
  vsPrice: string
  returnPct: string
  returnLow: boolean
  hkReturn: string
}
interface Ruler {
  floor: number
  floorLabel: string
  likelyLeft: number
  likelyWidth: number
  likelyMid: number
  likelyIsPoint: boolean
  likelyLabel: string
  bestLeft: number
  bestWidth: number
  bestMid: number
  bestIsPoint: boolean
  bestLabel: string
  now: number
  nowLabel: string
  nowAboveBest: boolean
  hkPos: number | null
  hkLabel: string
}
interface Valuation {
  pe: string
  pb: string
  dividend: string
  dividendBuyback: string
  rewrite: string
  head: string
  metaRight: string
  zeroGrowth: string
  horizon: number
  rStr: string
  dual: DualListing | null
  ruler: Ruler
  tiers: ValTier[]
}
interface Report {
  slug: string
  company: string
  code: string
  hkCode: string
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
  cardThesis: string
  anchors: AnchorItem[]
  pages: ReportPage[]
  valuation: Valuation | null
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
  hkCode: string
  industry: string
  stance: string
  tone: string
  thesis: string
  cardThesis: string
  anchors: AnchorItem[]
  pages: ReportPage[]
  valuation: Valuation | null
}

withDefaults(defineProps<{ title?: string }>(), { title: '' })

const reports = (data.reports || []) as Report[]

// 顺序由 research-reports.mjs 的 sortReports 在构建期定好（更新时间降序）
const items: Item[] = reports.map((r) => ({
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
  hkCode: r.hkCode || '',
  industry: r.industry,
  stance: r.stance,
  tone: r.tone,
  thesis: r.thesis,
  cardThesis: r.cardThesis || r.thesis,
  anchors: r.anchors || [],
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
// 底栏列数（宽屏）：≤7 页一行排满；更多页时按尽量均匀的行数换行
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
          <div class="research-desk__title">
            <div class="research-desk__title-left">
              <h3><a :href="reportHref(r.slug, 'index.html')">{{ r.title }}</a></h3>
              <span class="code">{{ r.code }}<template v-if="r.hkCode"> · {{ r.hkCode }}</template></span>
            </div>
            <span class="read-cue" aria-hidden="true">读研报 →</span>
          </div>

          <!-- 严格对称参数带：A+H 两地 4 格 / 单地 v2 4 格 / 老 6 页 2 格 -->
          <dl v-if="r.valuation && r.valuation.dual" class="research-desk__stats is-4col">
            <div class="stat-cell">
              <dt>A 股全股本市值</dt>
              <dd>{{ r.marketCap }}<small>{{ r.capUnit }}</small></dd>
              <span class="stat-sub">收盘 {{ r.finalPrice }} {{ r.priceUnit }}</span>
            </div>
            <div class="stat-cell">
              <dt>H 股全股本市值</dt>
              <dd>{{ r.valuation.dual.hkMarketCap }}<small>{{ r.capUnit }}</small></dd>
              <span class="stat-sub">收盘 {{ r.valuation.dual.hkPrice }} 港元</span>
            </div>
            <div class="stat-cell">
              <dt>A / H 溢价率</dt>
              <dd :class="r.valuation.dual.premiumPct > 0 ? 'is-premium' : 'is-discount'">{{ r.valuation.dual.premiumText }}</dd>
              <span class="stat-sub">{{ r.valuation.dual.premiumNote || '同股本折算比价' }}</span>
            </div>
            <div class="stat-cell">
              <dt>{{ r.valuation.pe !== '—' ? 'PE · PB · 股息' : 'PB · 股息率' }}</dt>
              <dd>
                <template v-if="r.valuation.pe !== '—'">{{ r.valuation.pe }}<small v-if="r.valuation.pb !== '—'">/ {{ r.valuation.pb }}</small></template>
                <template v-else>{{ r.valuation.pb }}</template>
              </dd>
              <span class="stat-sub">
                股息 {{ r.valuation.dividend || '—' }}<template v-if="r.valuation.dividendBuyback">（含回购 {{ r.valuation.dividendBuyback }}）</template><template v-else-if="r.valuation.dividend === '0.00%'"> · 无分红</template>
              </span>
            </div>
          </dl>

          <dl v-else-if="r.valuation" class="research-desk__stats is-4col">
            <div class="stat-cell">
              <dt>收盘价</dt>
              <dd>{{ r.finalPrice }}<small>{{ r.priceUnit }}</small></dd>
              <span class="stat-sub">{{ r.priceDate }}</span>
            </div>
            <div class="stat-cell">
              <dt>全股本市值</dt>
              <dd>{{ r.marketCap }}<small>{{ r.capUnit }}</small></dd>
              <span class="stat-sub">估值基准口径</span>
            </div>
            <div class="stat-cell">
              <dt>{{ r.valuation.pe !== '—' ? 'PE(TTM) · PB' : '市净率 PB' }}</dt>
              <dd>{{ r.valuation.pe !== '—' ? r.valuation.pe : r.valuation.pb }}</dd>
              <span class="stat-sub">{{ r.valuation.pe !== '—' ? `PB ${r.valuation.pb}` : '起步期仅列 PB' }}</span>
            </div>
            <div class="stat-cell">
              <dt>股息率 · 改写</dt>
              <dd>{{ r.valuation.dividend || '—' }}</dd>
              <span class="stat-sub">{{ r.valuation.rewrite || '—' }}</span>
            </div>
          </dl>

          <dl v-else class="research-desk__stats is-2col">
            <div class="stat-cell">
              <dt>终审价</dt>
              <dd>{{ r.finalPrice }}<small>{{ r.priceUnit }}</small></dd>
            </div>
            <div class="stat-cell">
              <dt>总市值</dt>
              <dd>{{ r.marketCap }}<small>{{ r.capUnit }}</small></dd>
            </div>
          </dl>

          <p class="judge">{{ r.cardThesis }}</p>

          <!-- 严格对称 3 列结构锚点（v2 研报） -->
          <div v-if="r.anchors.length" class="research-desk__anchors">
            <div v-for="(item, idx) in r.anchors" :key="idx" class="anchor-col">
              <span class="anchor-k">{{ item.k }}</span>
              <span class="anchor-v">{{ item.v }}</span>
              <span class="anchor-d">{{ item.d }}</span>
            </div>
          </div>
        </div>

        <!-- 第一性纯净永续 DCF 估值带（标尺 + 4 列宽轨横向条） -->
        <section v-if="r.valuation" class="research-desk__val" aria-label="估值坐标与三档情景对照">
          <div class="val-head">
            <span>{{ r.valuation.head }}</span>
            <span v-if="r.valuation.metaRight" class="meta-r">{{ r.valuation.metaRight }}</span>
          </div>

          <div class="val-ruler-box">
            <div class="val-ruler-top">
              <span
                v-if="r.valuation.ruler.hkPos !== null"
                class="r-tag is-hk"
                :style="{ left: r.valuation.ruler.hkPos + '%' }"
              >{{ r.valuation.ruler.hkLabel }} ↓</span>
              <span
                class="r-tag"
                :class="{ 'is-bear': r.valuation.ruler.nowAboveBest }"
                :style="{ left: r.valuation.ruler.now + '%' }"
              >{{ r.valuation.ruler.nowLabel }} ↓</span>
            </div>
            <div class="val-ruler">
              <div class="line"></div>
              <div class="d-floor" :style="{ left: r.valuation.ruler.floor + '%' }"></div>
              <div
                v-if="r.valuation.ruler.likelyIsPoint"
                class="d-likely"
                :style="{ left: r.valuation.ruler.likelyMid + '%' }"
              ></div>
              <div
                v-else
                class="b-likely"
                :style="{ left: r.valuation.ruler.likelyLeft + '%', width: r.valuation.ruler.likelyWidth + '%' }"
              ></div>
              <div
                v-if="r.valuation.ruler.bestIsPoint"
                class="d-best"
                :style="{ left: r.valuation.ruler.bestMid + '%' }"
              ></div>
              <div
                v-else
                class="b-best"
                :style="{ left: r.valuation.ruler.bestLeft + '%', width: r.valuation.ruler.bestWidth + '%' }"
              ></div>
              <div
                v-if="r.valuation.ruler.hkPos !== null"
                class="p-hk"
                :style="{ left: r.valuation.ruler.hkPos + '%' }"
              ></div>
              <div
                class="p-now"
                :class="{ 'is-bear': r.valuation.ruler.nowAboveBest }"
                :style="{ left: r.valuation.ruler.now + '%' }"
              ></div>
            </div>
            <div class="val-ruler-bot">
              <span :style="{ left: r.valuation.ruler.floor + '%' }">{{ r.valuation.ruler.floorLabel }}</span>
              <span :style="{ left: r.valuation.ruler.likelyMid + '%' }">{{ r.valuation.ruler.likelyLabel }}</span>
              <span :style="{ left: r.valuation.ruler.bestMid + '%' }">{{ r.valuation.ruler.bestLabel }}</span>
            </div>
          </div>

          <div class="val-strip-head" aria-hidden="true">
            <span>情景档位</span>
            <span>{{ r.valuation.horizon }} 年后稳态利润</span>
            <span>{{ r.valuation.rStr }}% 尺子坐标价</span>
            <span>现价长期回报（永续 DCF）</span>
          </div>
          <div class="val-strips">
            <div v-for="tier in r.valuation.tiers" :key="tier.key" class="val-strip" :class="{ 'is-hit': tier.hit }">
              <div class="vs-tier">
                <b>{{ tier.name }}</b>
                <span :class="{ 'val-hit-pill': tier.hit }">{{ tier.posNote }}</span>
              </div>
              <div class="vs-col">
                <b>{{ tier.profit }}<small>亿/年</small></b>
                <span>{{ tier.profitSub }}</span>
              </div>
              <div class="vs-col">
                <b>{{ tier.coordPrice }}</b>
                <span>{{ tier.vsPrice }}</span>
              </div>
              <div class="vs-col is-ret" :class="{ 'is-low': tier.returnLow }">
                <b>{{ tier.returnPct }}</b>
                <span v-if="tier.hkReturn">{{ tier.hkReturn }}</span>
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
