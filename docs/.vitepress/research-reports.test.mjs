import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  extractReportFields,
  extractRootVars,
  formatUpdatedAt,
  isValidUpdatedAt,
  loadReports,
  readReport,
  siteTokenCss,
  sortReports,
  stanceTone,
  valuationView,
} from './research-reports.mjs'

const INTRO = `<!DOCTYPE html><html><body>
<header class="topbar"><div class="brand-group">
  <a class="back-link" href="/投资/">← 研究入口</a>
  <span class="ticker-box">测试公司 <span class="ticker-code">000001.SZ</span></span>
</div>
<nav class="layer-tabs" aria-label="研报导航"><a class="layer-tab" aria-current="page" href="index.html">引言</a><a class="layer-tab" href="business.html">生意与前提</a></nav></header>
<section id="s1-1" data-title="判断">
  <div class="badge-row"><span class="badge badge-dark">引言</span><span class="badge">价格时点 2026-11-20 收盘</span><span class="badge">终审价 <span class="num">44.85</span> 元</span><span class="badge">总市值 <span class="num">2,589</span> 亿元</span><span class="badge badge-crimson"><span class="sq-dot"></span> 看空（长期价值）· 附条件</span></div>
  <h2>判断</h2>
  <div class="thesis-banner">一句判断，含 <span class="num">12</span> 个数。</div>
</section>
<section id="s1-2"><div class="thesis-banner">不是这一句</div></section>
</body></html>`

function withoutPart(html, pattern) {
  assert.ok(pattern.test(html))
  return html.replace(pattern, '')
}

test('从引言页取到全部字段', () => {
  const fields = extractReportFields(INTRO, 'report-000001-sz')
  assert.equal(fields.company, '测试公司')
  assert.equal(fields.code, '000001.SZ')
  assert.equal(fields.stance, '看空（长期价值）· 附条件')
  assert.equal(fields.priceDate, '2026-11-20')
  assert.equal(fields.thesis, '一句判断，含 12 个数。')
  assert.deepEqual(fields.pages, [
    { text: '引言', href: 'index.html' },
    { text: '生意与前提', href: 'business.html' },
  ])
})

test('取到终审价', () => {
  assert.equal(extractReportFields(INTRO, 'report-000001-sz').finalPrice, '44.85')
})

test('价格标签写作「收盘价」时也取到终审价', () => {
  const html = INTRO.replace('<span class="badge">终审价 ', '<span class="badge">收盘价 ')
  assert.equal(extractReportFields(html, 'report-000001-sz').finalPrice, '44.85')
})

test('取到总市值', () => {
  assert.equal(extractReportFields(INTRO, 'report-000001-sz').marketCap, '2,589')
})

test('缺总市值 badge 时抛错并含「总市值」', () => {
  const html = withoutPart(INTRO, /<span class="badge">总市值[\s\S]*?亿元<\/span>/)
  assert.throws(
    () => extractReportFields(html, 'report-000001-sz'),
    (err) => err.message.includes('report-000001-sz') && err.message.includes('总市值'),
  )
})

test('A 股夹具：单位为元、亿元', () => {
  const f = extractReportFields(INTRO, 'report-000001-sz')
  assert.equal(f.priceUnit, '元')
  assert.equal(f.capUnit, '亿元')
})

test('港股夹具：取到港元、亿港元', () => {
  const html = INTRO
    .replace(/终审价 <span class="num">44.85<\/span> 元/, '收盘价 <span class="num">3.21</span> 港元')
    .replace(/总市值 <span class="num">2,589<\/span> 亿元/, '总市值 <span class="num">1,234</span> 亿港元')
  const f = extractReportFields(html, 'report-00001-hk')
  assert.deepEqual([f.finalPrice, f.priceUnit, f.marketCap, f.capUnit], ['3.21', '港元', '1,234', '亿港元'])
})

test('美股夹具：取到美元、亿美元', () => {
  const html = INTRO
    .replace(/终审价 <span class="num">44.85<\/span> 元/, '首日收盘价 <span class="num">97.17</span> 美元')
    .replace(/总市值 <span class="num">2,589<\/span> 亿元/, '完全稀释市值 <span class="num">17,633</span> 亿美元')
  const f = extractReportFields(html, 'report-ant-o')
  assert.deepEqual([f.finalPrice, f.priceUnit, f.marketCap, f.capUnit], ['97.17', '美元', '17,633', '亿美元'])
})

test('美股夹具缺市值徽标时仍抛错', () => {
  const html = withoutPart(INTRO, /<span class="badge">总市值[\s\S]*?亿元<\/span>/)
    .replace(/终审价 <span class="num">44.85<\/span> 元/, '首日收盘价 <span class="num">97.17</span> 美元')
  assert.throws(() => extractReportFields(html, 'report-ant-o'), (err) => err.message.includes('总市值'))
})

test('缺终审价 badge 时抛错并含「终审价」', () => {
  const html = withoutPart(INTRO, /<span class="badge">终审价[\s\S]*?元<\/span>/)
  assert.throws(
    () => extractReportFields(html, 'report-000001-sz'),
    (err) => err.message.includes('report-000001-sz') && err.message.includes('终审价'),
  )
})

test('缺任一字段时抛错并报出 slug 与字段名', () => {
  const cases = [
    ['公司名/代码', /<span class="ticker-box">[\s\S]*?<\/span><\/span>/],
    ['立场', /<span class="badge badge-crimson"><span class="sq-dot"><\/span>[^<]*<\/span>/],
    ['价格时点', /<span class="badge">价格时点[^<]*<\/span>/],
    ['一句判断', /<div class="thesis-banner">一句判断[\s\S]*?<\/div>/],
    ['layer-tabs', /<nav class="layer-tabs"[\s\S]*?<\/nav>/],
    ['s1-1 段', /<section id="s1-1"/],
  ]
  for (const [field, pattern] of cases) {
    const html = withoutPart(INTRO, pattern)
    assert.throws(
      () => extractReportFields(html, 'report-000001-sz'),
      (err) => err.message.includes('report-000001-sz') && err.message.includes(field),
      field,
    )
  }
})

test('formatUpdatedAt 输出北京时间 +08:00，跨日正确', () => {
  assert.equal(formatUpdatedAt(new Date('2026-11-22T05:05:09Z')), '2026-11-22T13:05:09+08:00')
  assert.equal(formatUpdatedAt(new Date('2026-11-22T16:30:00Z')), '2026-11-23T00:30:00+08:00')
  assert.throws(() => formatUpdatedAt(new Date('x')))
})

test('isValidUpdatedAt 只认 +08:00 的真实时刻', () => {
  assert.equal(isValidUpdatedAt('2026-11-22T13:05:00+08:00'), true)
  for (const bad of ['2026-11-22', '2026-11-22T13:05:00Z', '2026-11-22T13:05:00+09:00', '2026-02-30T10:00:00+08:00', '', 123, null]) {
    assert.equal(isValidUpdatedAt(bad), false, `isValidUpdatedAt(${JSON.stringify(bad)})`)
  }
})

test('按更新时间降序，缺省回退价格时点，同刻比价格时点再比代码', () => {
  const rows = [
    { code: '300750.SZ', priceDate: '2026-11-20', updatedAt: '2026-11-22T10:00:00+08:00' },
    { code: '000002.SZ', priceDate: '2026-11-22', updatedAt: '' },
    { code: '600519.SH', priceDate: '2026-11-18', updatedAt: '2026-11-23T09:00:00+08:00' },
    { code: '002714.SZ', priceDate: '2026-11-20', updatedAt: '2026-11-22T10:00:00+08:00' },
    { code: '000003.SZ', priceDate: '2026-11-23', updatedAt: '' },
    { code: '000001.SZ', priceDate: '2026-11-21', updatedAt: '2026-11-22T10:00:00+08:00' },
  ]
  assert.deepEqual(
    sortReports(rows).map((r) => r.code),
    ['600519.SH', '000003.SZ', '000001.SZ', '002714.SZ', '300750.SZ', '000002.SZ'],
  )
})

test('取第一个 :root 块的全部 --* 声明', () => {
  const css = `/* c */
:root {
  /* palette */
  --bg: #fafaf9;
  --font-sans: "PingFang SC", sans-serif;
  --radius: 0px;
}
:root { --later: 1; }
.x { --not-root: 2; }`
  assert.deepEqual(extractRootVars(css), [
    ['--bg', '#fafaf9'],
    ['--font-sans', '"PingFang SC", sans-serif'],
    ['--radius', '0px'],
  ])
})

test('loadReports 按排序返回并取首家样式变量', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-test-'))
  try {
    for (const [slug, date, code, meta] of [
      ['report-000001-sz', '2026-11-18', '000001.SZ', '{"industry":"测试行业","updatedAt":"2026-11-22T13:05:00+08:00"}'],
      ['report-000002-sz', '2026-11-20', '000002.SZ', '{"industry":"测试行业"}'],
    ]) {
      const set = path.join(dir, slug)
      fs.mkdirSync(path.join(set, 'assets'), { recursive: true })
      fs.writeFileSync(
        path.join(set, 'index.html'),
        INTRO.replace('000001.SZ', code).replace('2026-11-20', date),
      )
      fs.writeFileSync(path.join(set, 'blog-meta.json'), meta)
      fs.writeFileSync(path.join(set, 'assets', 'report.css'), `:root { --bg: ${slug}; }`)
    }
    const { reports, cssVars } = loadReports(dir)
    assert.deepEqual(reports.map((r) => r.slug), ['report-000001-sz', 'report-000002-sz'])
    assert.equal(reports[0].industry, '测试行业')
    assert.equal(reports[0].tone, 'bear')
    assert.deepEqual(cssVars, [['--bg', 'report-000001-sz']])
    assert.equal(reports[0].updatedAt, '2026-11-22T13:05:00+08:00')
    assert.equal(reports[0].updatedDate, '2026-11-22')
    assert.equal(reports[1].updatedAt, '')
    assert.equal(reports[1].updatedDate, '2026-11-20')

    for (const bad of ['"2026-11-22"', '"2026-11-22T13:05:00Z"', '""', 'null']) {
      fs.writeFileSync(path.join(dir, 'report-000001-sz', 'blog-meta.json'), `{"industry":"测试行业","updatedAt":${bad}}`)
      assert.throws(
        () => loadReports(dir),
        (err) => err.message.includes('report-000001-sz') && err.message.includes('updatedAt') && !err.message.includes('行业'),
        bad,
      )
    }

    fs.writeFileSync(path.join(dir, 'report-000001-sz', 'blog-meta.json'), '{"industry":"测试行业"}')
    fs.writeFileSync(path.join(dir, 'report-000002-sz', 'blog-meta.json'), '{"industry":""}')
    assert.throws(() => loadReports(dir), /report-000002-sz.*行业/)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('siteTokenCss 生成三块全站变量', () => {
  const css = siteTokenCss([
    ['--bg', '#fafaf9'],
    ['--primary', '#2949a4'],
    ['--font-serif', '"Noto Serif SC", serif'],
  ])
  assert.ok(css.includes('html:not(.dark)'))
  assert.ok(css.includes('--vp-c-bg: var(--bg)'))
  assert.ok(css.includes('html:root'))
  assert.ok(css.includes('html.dark'))
  assert.ok(css.includes('color-mix(in srgb, #2949a4 55%, white)'))
  assert.ok(!css.includes('&quot;'))
})

test('siteTokenCss 空数组返回空串，非法值抛错', () => {
  assert.equal(siteTokenCss([]), '')
  assert.throws(() => siteTokenCss([['--bg', '</style><script>']]), /</)
  assert.throws(() => siteTokenCss([['bg', '#fff']]), /--/)
})

test('stanceTone 把立场文字映射为 bear / bull / neutral', () => {
  const cases = [
    ['看空（长期价值）· 附条件', 'bear'],
    ['回避', 'bear'],
    ['卖出', 'bear'],
    ['减持', 'bear'],
    ['看多', 'bull'],
    ['买入（附条件）', 'bull'],
    ['进场', 'bull'],
    ['增持', 'bull'],
    ['中性', 'neutral'],
    ['观望', 'neutral'],
    ['持有', 'neutral'],
    ['观察', 'neutral'],
    ['中性偏多', 'neutral'],
    ['短期看多，长期看空', 'bull'],
    ['看空，待看多信号确认', 'bear'],
    ['不看空', 'neutral'],
    ['暂不买入', 'neutral'],
    ['等待进场', 'neutral'],
    ['观察，等待进场', 'neutral'],
    ['', 'neutral'],
    [undefined, 'neutral'],
    ['其他', 'neutral'],
  ]
  for (const [input, expected] of cases) {
    assert.equal(stanceTone(input), expected, `stanceTone(${JSON.stringify(input)})`)
  }
})

test('stanceTone 认新短签并锁住已上架六家的旧徽标', () => {
  const cases = [
    ['看不懂 · 价格大致合理', 'neutral'],
    ['看不懂 · 卡在还没发生的事上', 'neutral'],
    ['看空 · 长期价值偏贵', 'bear'],
    ['看空（长期价值）· 附周期条件', 'bear'],
    ['有条件看多', 'bull'],
    ['超出极限区 · 无容错', 'bear'],
    ['超出极限区 · 容错薄', 'bear'],
    ['极限区 · 容错薄', 'bear'],
    ['理性区 · 有容错', 'neutral'],
    ['底线区 · 容错厚', 'neutral'],
    ['位置待定 · 等名单落地', 'neutral'],
    ['并非无容错', 'neutral'],
  ]
  for (const [input, expected] of cases) {
    assert.equal(stanceTone(input), expected, `stanceTone(${JSON.stringify(input)})`)
  }
})

test('readReport 新布局：从页签「引言」指向的 intro.html 取元数据', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-intro-'))
  try {
    const set = path.join(dir, 'report-000001-sz')
    fs.mkdirSync(set)
    fs.writeFileSync(path.join(set, 'blog-meta.json'), '{"industry":"测试"}')
    const tabs = '<nav class="layer-tabs"><a class="layer-tab" href="index.html">逻辑拆解</a><a class="layer-tab" href="./intro.html#s1-1">引言</a></nav>'
    fs.writeFileSync(
      path.join(set, 'index.html'),
      `<html><body><span class="ticker-box">测试公司 <span class="ticker-code">000001.SZ</span></span>${tabs}</body></html>`,
    )
    fs.writeFileSync(
      path.join(set, 'intro.html'),
      INTRO.replace(/<nav class="layer-tabs"[\s\S]*?<\/nav>/, tabs.replace('./intro.html#s1-1', 'intro.html')),
    )
    const r = readReport(set)
    assert.equal(r.finalPrice, '44.85')
    assert.equal(r.code, '000001.SZ')
    assert.equal(r.pages.length, 2)

    fs.rmSync(path.join(set, 'intro.html'))
    assert.throws(() => readReport(set), /引言页 intro\.html 不存在/)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('readReport 老布局：index.html 就是引言页', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-old-'))
  try {
    const set = path.join(dir, 'report-000001-sz')
    fs.mkdirSync(set)
    fs.writeFileSync(path.join(set, 'blog-meta.json'), '{"industry":"测试"}')
    fs.writeFileSync(path.join(set, 'index.html'), INTRO)
    const r = readReport(set)
    assert.equal(r.finalPrice, '44.85')
    assert.equal(r.pages.length, 2)
    assert.equal(r.valuation, null)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('valuationView 把 dossier 收成第一性纯净永续 DCF 三档，缺资产时为空', () => {
  assert.equal(valuationView(null), null)
  assert.equal(valuationView({}), null)
  const view = valuationView({
    identity: { hk_code: '03750.HK' },
    verdict: { rewrite_direction: '两边未分' },
    valuation_anchor: {
      price: { close_yuan: 218.8, market_cap_yi: 10124.42, pe_ttm: 11.54, pb: 2.62 },
      implied: {
        unified_r_pct: 10, horizon_years: 10, terminal_total_yi: 1217.93,
        cagr_total_pct: 6.56, cagr_main_pct: 6.96, e0_total_yi: 645.08,
        excess_cash_yi: 1700.46,
      },
      yields: { dividend_yield_pct: 3.5657, dividend_buyback_yield_pct: 4.0, zero_growth_return_pct: 7.08 },
      three_scenarios: {
        floor: {
          terminal_total_yi: 645.08, coord_price_yuan: 139.41, vs_price_pct: -36.28,
          cagr_total_pct: 0, implied_return_pct: 6.37,
        },
        likely: {
          terminal_total_yi_range: [1100, 1350],
          coord_price_yuan_range: [202.98, 236.29],
          cagr_total_pct_range: [5.48, 7.66],
          vs_price_pct_range: [-7.23, 7.99],
          implied_return_pct_range: [9.35, 10.68],
        },
        best: {
          terminal_total_yi_range: [1800, 2100],
          coord_price_yuan_range: [294.52, 332.47],
          cagr_total_pct_range: [10.81, 12.53],
          vs_price_pct_range: [34.61, 51.95],
          implied_return_pct_range: [12.72, 13.89],
        },
      },
    },
    extras: [
      { key: 'H股收盘价', value: 320.8 },
      { key: 'AH折价', value: -20.37 },
    ],
  })
  assert.equal(view.tiers[0].returnPct, '6.37%')
  assert.equal(view.tiers[0].posNote, '现价押其 1.89×')
  assert.equal(view.tiers[0].vsPrice, '较现价 −36%')
  assert.equal(view.tiers[1].hit, true)
  assert.equal(view.tiers[1].posNote, '现价落点')
  assert.equal(view.tiers[1].coordPrice, '202.98–236.29 元')
  assert.equal(view.tiers[1].returnPct, '9.35%–10.68%')
  assert.equal(view.tiers[2].posNote, '现价押其 0.58–0.68×')
  assert.equal(view.tiers[2].returnPct, '12.72%–13.89%')
  assert.equal(view.pe, '11.54×')
  assert.equal(view.rewrite, '两边未分')
  assert.equal(view.dual.hkCode, '03750.HK')
  assert.equal(view.dual.hkPrice, '320.80')
  assert.equal(view.dual.hkMarketCap, '12,714.33')
  assert.equal(view.dual.premiumText, '−20.37%')
  assert.equal(view.ruler.likelyIsPoint, false)
  assert.ok(view.ruler.hkPos > view.ruler.now)
})

test('valuationView 支持单点情景、等差爬坡、两地并列与无 PE（仅 PB）', () => {
  const view = valuationView({
    identity: { hk_code: '06160.HK' },
    verdict: {
      rewrite_direction: '负向证伪更近',
      one_line_summary: 'A 股现价回报 1.40% / 4.83% / 7.90%（港股 1.82% / 6.09% / 9.78%），股息率 0.00%。',
    },
    valuation_anchor: {
      price: { close_yuan: 293.1, market_cap_yi: 4352.36, pe_ttm: null, pb: 11.02 },
      implied: {
        unified_r_pct: 10, horizon_years: 10, terminal_total_yi: 643.11,
        ramp_shape: 'arithmetic', multiple: 1.36, multiple_label: '极限',
        cagr_total_pct: null, cagr_main_pct: null, e0_total_yi: null,
        q_primary: 1.0, excess_cash_yi: 309.32,
      },
      yields: { dividend_yield_pct: 0, zero_growth_return_pct: null },
      three_scenarios: {
        floor: {
          terminal_total_yi: 64.64, coord_price_yuan: 29.8, vs_price_pct: -89.83,
          cagr_total_pct: null, implied_return_pct: 1.4,
        },
        likely: {
          terminal_total_yi_range: [257.32, 257.32],
          coord_price_yuan_range: [117.5, 117.5],
          cagr_total_pct_range: [null, null],
          vs_price_pct_range: [-59.91, -59.91],
          implied_return_pct_range: [4.83, 4.83],
        },
        best: {
          terminal_total_yi_range: [472.24, 472.24],
          coord_price_yuan_range: [215.32, 215.32],
          cagr_total_pct_range: [null, null],
          vs_price_pct_range: [-26.54, -26.54],
          implied_return_pct_range: [7.9, 7.9],
        },
      },
    },
    extras: [
      { key: '港股收盘价', value: 259.2 },
      { key: '总市值_港', value: 3293.75 },
      { key: 'A对港溢价', value: 32.14 },
      { key: '押的含息_港_10', value: 486.48 },
      { key: '理性_回报_港', value: 6.09 },
      { key: '极限_回报_港', value: 9.78 },
    ],
  })
  assert.equal(view.pe, '—')
  assert.equal(view.pb, '11.02×')
  assert.equal(view.head, '10% 统一尺子现价押注：A 股 643.11 亿元 · 港股 486.48 亿元（从零等差 10 年 · q=1.00）')
  assert.equal(view.dual.hkMarketCap, '3,293.75')
  assert.equal(view.dual.premiumText, '+32.14%')
  assert.equal(view.ruler.likelyIsPoint, true)
  assert.equal(view.ruler.bestIsPoint, true)
  assert.equal(view.tiers[0].hkReturn, '港股 1.82%')
  assert.equal(view.tiers[1].profit, '257.32')
  assert.equal(view.tiers[1].profitSub, '从零等差 10 年')
  assert.equal(view.tiers[1].posNote, '现价押其 2.50×')
  assert.equal(view.tiers[1].coordPrice, '117.50 元')
  assert.equal(view.tiers[1].vsPrice, '较现价 −60%')
  assert.equal(view.tiers[1].returnPct, '4.83%')
  assert.equal(view.tiers[1].hkReturn, '港股 6.09%')
  assert.equal(view.tiers[2].returnPct, '7.90%')
  assert.equal(view.tiers[2].hkReturn, '港股 9.78%')
})
