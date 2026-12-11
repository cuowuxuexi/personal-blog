<script setup lang="ts">
import { computed } from 'vue'
import { withBase } from 'vitepress'
import { data } from '../../topics.data.mjs'

interface RelReport {
  code: string
  slug: string
  company: string
}

interface Topic {
  title: string
  summary: string
  date: string
  industry: string
  readingTime: string
  cover: string
  href: string
  relatedReports: RelReport[]
}

const props = withDefaults(
  defineProps<{ limit?: number; title?: string; featured?: boolean }>(),
  { limit: 0, title: '', featured: false },
)

const all = (data || []) as Topic[]
const shown = computed(() => (props.limit > 0 ? all.slice(0, props.limit) : all))
const isFeaturedSingle = computed(() => props.featured && shown.value.length === 1)
const showMore = computed(() => !props.title && props.limit > 0 && (props.featured || all.length > props.limit))
const assetSrc = (src: string) => (src.startsWith('/') ? withBase(src) : src)
</script>

<template>
  <section
    v-if="all.length"
    class="video-shelf topic-shelf"
    :class="{
      'video-shelf--featured': featured,
      'video-shelf--single': isFeaturedSingle,
      'video-shelf--pair': featured && shown.length === 2,
    }"
  >
    <div v-if="!featured" class="video-shelf__rule"></div>
    <div class="sec-head">
      <h1 v-if="title">{{ title }}</h1>
      <h2 v-else>专题</h2>
      <span class="count">{{ all.length }}</span>
      <a v-if="showMore" class="more" :href="withBase('/专题/')">全部专题 →</a>
    </div>

    <div v-if="isFeaturedSingle" class="video-shelf__featured">
      <article class="video-shelf__lead topic-shelf__lead">
        <div class="video-shelf__thumb topic-shelf__thumb">
          <img :src="assetSrc(shown[0].cover)" :alt="shown[0].title" loading="lazy" />
          <span class="video-shelf__dur">{{ shown[0].industry }}</span>
        </div>
        <div class="video-shelf__lead-body">
          <div class="video-shelf__lead-meta">
            <span class="video-shelf__tag">深度专题</span>
            <span class="video-shelf__date"><time :datetime="shown[0].date">{{ shown[0].date }}</time></span>
            <span class="video-shelf__meta-dur"><span class="sep" aria-hidden="true">/</span> 阅读 {{ shown[0].readingTime }}</span>
          </div>
          <h3>
            <a :href="assetSrc(shown[0].href)">{{ shown[0].title }}</a>
          </h3>
          <p class="topic-shelf__summary">{{ shown[0].summary }}</p>
          <div class="video-shelf__lead-foot">
            <span class="video-shelf__cta" aria-hidden="true">阅读完整对谈 →</span>
            <span v-if="shown[0].relatedReports.length" class="video-shelf__rel">
              关联研报：
              <template v-for="(r, idx) in shown[0].relatedReports" :key="r.slug">
                <span v-if="idx > 0"> · </span>
                <a :href="withBase(`/html/${r.slug}/index.html`)">{{ r.company }}</a>
              </template>
            </span>
          </div>
        </div>
      </article>
    </div>

    <div v-else class="video-shelf__grid">
      <article v-for="t in shown" :key="t.href" class="video-shelf__card topic-shelf__card">
        <a :href="assetSrc(t.href)">
          <div class="video-shelf__thumb topic-shelf__thumb">
            <img :src="assetSrc(t.cover)" :alt="t.title" loading="lazy" />
            <span class="video-shelf__dur">{{ t.industry }}</span>
          </div>
          <h4>{{ t.title }}</h4>
        </a>
        <p class="topic-shelf__card-sum">{{ t.summary }}</p>
        <p>
          {{ t.date }} · {{ t.readingTime }}
          <template v-if="t.relatedReports.length">
            · 关联：
            <template v-for="(r, idx) in t.relatedReports" :key="r.slug">
              <span v-if="idx > 0"> / </span>
              <a :href="withBase(`/html/${r.slug}/index.html`)">{{ r.company }}</a>
            </template>
          </template>
        </p>
      </article>
    </div>
  </section>
  <div v-else-if="title" class="video-shelf video-shelf--empty">
    <div class="sec-head">
      <h1>{{ title }}</h1>
    </div>
    <p class="facts">暂无专题</p>
  </div>
</template>
