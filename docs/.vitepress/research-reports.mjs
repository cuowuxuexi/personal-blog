import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * 研报集元数据提取（只在 Node 端用）。
 * 研报集 = docs/public/html/report-<slug>/，引言页结构以牧原六页为准。
 * 任何字段取不到就抛错，报出 slug 与字段名，不静默留空。
 */

const PUBLIC_HTML_DIR = path.resolve(fileURLToPath(new URL('../public/html', import.meta.url)))

function decodeEntities(text) {
  return text
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
}

export function textOf(html) {
  return decodeEntities(String(html || '').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim()
}

function classTokens(attrs) {
  const match = String(attrs).match(/(?<=^|\s)class\s*=\s*["']([^"']*)["']/i)
  return match ? match[1].split(/\s+/).filter(Boolean) : []
}

/** 在 html 里找第一个带指定 class 的元素，按同名标签配平，返回内部 html 与开标签属性。 */
export function findElement(html, { className, tag, id } = {}) {
  const source = String(html || '')
  const open = /<([a-zA-Z][\w-]*)\b([^>]*)>/g
  let match
  while ((match = open.exec(source))) {
    const [whole, name, attrs] = match
    if (tag && name.toLowerCase() !== tag) continue
    if (className && !classTokens(attrs).includes(className)) continue
    if (id && !new RegExp(`(?<=^|\\s)id\\s*=\\s*["']${id}["']`, 'i').test(attrs)) continue
    const start = match.index + whole.length
    const re = new RegExp(`<(/?)${name}\\b[^>]*>`, 'gi')
    re.lastIndex = start
    let depth = 1
    let close
    while ((close = re.exec(source))) {
      depth += close[1] ? -1 : 1
      if (depth === 0) return { inner: source.slice(start, close.index), attrs }
    }
    return null
  }
  return null
}

/** 从一页引言 HTML 取全部字段。缺任一字段抛错，信息含 slug 与字段名。 */
export function extractReportFields(html, slug = '?') {
  const need = (field, value) => {
    if (value === undefined || value === null || value === '') {
      throw new Error(`${slug}: 研报元数据缺少字段「${field}」`)
    }
    return value
  }

  const box = findElement(html, { className: 'ticker-box' })
  need('公司名/代码', box)
  const codeEl = findElement(box.inner, { className: 'ticker-code' })
  const code = need('代码', codeEl && textOf(codeEl.inner))
  const company = need('公司名', textOf(box.inner.replace(/<span[^>]*ticker-code[\s\S]*?<\/span>/i, '')))

  const section = need('s1-1 段', findElement(html, { tag: 'section', id: 's1-1' }))
  const row = need('badge-row', findElement(section.inner, { className: 'badge-row' }))
  const crimson = findElement(row.inner, { className: 'badge-crimson' })
  const stance = need('立场', crimson && textOf(crimson.inner))
  const dateMatch = textOf(row.inner).match(/价格时点\s*(\d{4}-\d{2}-\d{2})/)
  const priceDate = need('价格时点', dateMatch && dateMatch[1])
  const priceMatch = textOf(row.inner).match(/(?:终审价|收盘价)\s*([\d.,]+)\s*(港元|美元|元)/)
  const finalPrice = need('终审价', priceMatch && priceMatch[1])
  const priceUnit = priceMatch[2]
  const capMatch = textOf(row.inner).match(/(?:总市值|完全稀释市值)\s*([\d.,]+)\s*亿(港元|美元|元)/)
  const marketCap = need('总市值', capMatch && capMatch[1])
  const capUnit = `亿${capMatch[2]}`
  const banner = findElement(section.inner, { className: 'thesis-banner' })
  const thesis = need('一句判断', banner && textOf(banner.inner))

  const tabs = need('layer-tabs', findElement(html, { tag: 'nav', className: 'layer-tabs' }))
  const pages = []
  for (const m of tabs.inner.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = (m[1].match(/\bhref\s*=\s*["']([^"']*)["']/i) || [])[1]
    const text = textOf(m[2])
    if (href && text) pages.push({ text, href })
  }
  need('各页直达', pages.length ? pages : null)

  return { company, code, stance, priceDate, finalPrice, priceUnit, marketCap, capUnit, thesis, pages }
}

const UPDATED_AT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+08:00$/

/** Date → 北京时间 ISO（YYYY-MM-DDTHH:mm:ss+08:00），与机器时区无关。无效时间抛错。 */
export function formatUpdatedAt(date) {
  const ms = date instanceof Date ? date.getTime() : NaN
  if (Number.isNaN(ms)) throw new Error('formatUpdatedAt: 无效时间')
  const t = new Date(ms + 8 * 3600 * 1000)
  const p = (n) => String(n).padStart(2, '0')
  return `${t.getUTCFullYear()}-${p(t.getUTCMonth() + 1)}-${p(t.getUTCDate())}T${p(t.getUTCHours())}:${p(t.getUTCMinutes())}:${p(t.getUTCSeconds())}+08:00`
}

/** 格式对、且是真实存在的时刻（拒绝 2026-02-30 这类）。 */
export function isValidUpdatedAt(value) {
  return typeof value === 'string' && UPDATED_AT_RE.test(value) && formatUpdatedAt(new Date(value)) === value
}

export function readReportMeta(setDir) {
  const slug = path.basename(setDir)
  const metaFile = path.join(setDir, 'blog-meta.json')
  let meta
  try {
    meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'))
  } catch {
    meta = undefined
  }
  const industry = meta?.industry
  if (typeof industry !== 'string' || !industry.trim()) {
    throw new Error(`${slug}: 研报元数据缺少字段「行业」（blog-meta.json 的 industry）`)
  }
  let updatedAt = ''
  if (Object.hasOwn(meta, 'updatedAt')) {
    if (!isValidUpdatedAt(meta.updatedAt)) {
      throw new Error(`${slug}: blog-meta.json 的 updatedAt 格式不对：要 YYYY-MM-DDTHH:mm:ss+08:00，实际 ${JSON.stringify(meta.updatedAt)}`)
    }
    updatedAt = meta.updatedAt
  }
  return { industry, updatedAt }
}

const STANCE_KEYWORDS = [
  ['bear', ['看空', '回避', '卖出', '减持', '低配', '无容错', '容错薄']],
  ['bull', ['看多', '买入', '进场', '增持', '超配']],
  ['neutral', ['中性', '观望', '持有', '观察']],
]
const NEGATED = /[不未非勿待]$/

/** 立场文字 → 色调。取最早出现、且前一个字不是否定/等待词的关键字；都没有则 neutral。 */
export function stanceTone(stance) {
  const text = String(stance || '')
  let best = null
  for (const [tone, words] of STANCE_KEYWORDS) {
    for (const word of words) {
      let at = text.indexOf(word)
      while (at !== -1) {
        if (!NEGATED.test(text.slice(0, at)) && (best === null || at < best.at)) best = { tone, at }
        at = text.indexOf(word, at + 1)
      }
    }
  }
  return best ? best.tone : 'neutral'
}

/** 页签里文字恰为「引言」的那页：新研报是 intro.html，老研报就是 index.html。 */
function readIntroHtml(setDir, indexHtml, slug) {
  const tabs = findElement(indexHtml, { tag: 'nav', className: 'layer-tabs' })
  if (!tabs) return indexHtml
  for (const m of tabs.inner.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    if (textOf(m[2]).replace(/\s/g, '') !== '引言') continue
    const raw = (m[1].match(/\bhref\s*=\s*["']([^"']*)["']/i) || [])[1] || ''
    const href = raw.split('#')[0].replace(/^\.\//, '')
    if (!href || href === 'index.html') return indexHtml
    const file = path.resolve(setDir, href)
    const rel = path.relative(path.resolve(setDir), file)
    if (rel.startsWith('..') || path.isAbsolute(rel)) return indexHtml
    if (!fs.existsSync(file)) throw new Error(`${slug}: 引言页 ${href} 不存在`)
    return fs.readFileSync(file, 'utf8')
  }
  return indexHtml
}

function fmtNum(val, digits) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return null
  return Number(val).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

function fmtSigned(val, digits, zeroText) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '—'
  const n = Number(val)
  if (Math.abs(n) < 0.5 * 10 ** -digits) return zeroText
  const sign = n > 0 ? '+' : '−'
  return `${sign}${Math.abs(n).toFixed(digits)}%`
}

function fmtPlainPct(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '—'
  const n = Number(val)
  return `${n < 0 ? '−' : ''}${Math.abs(n).toFixed(2)}%`
}

function fmtMult(val, digits) {
  if (val === null || val === undefined || Number(val) <= 0) return '—'
  return `${Number(val).toFixed(digits)}×`
}

function samePair(pair) {
  return Array.isArray(pair) && pair.length === 2 && pair[0] != null && pair[1] != null && Math.abs(Number(pair[0]) - Number(pair[1])) < 1e-6
}

function fmtMultRange(pair, digits) {
  if (!Array.isArray(pair) || pair.length !== 2 || pair[0] == null || pair[1] == null) return '—'
  if (Number(pair[0]) <= 0 || Number(pair[1]) <= 0) return '—'
  if (samePair(pair)) return fmtMult(pair[0], digits)
  return `${Number(pair[0]).toFixed(digits)}–${Number(pair[1]).toFixed(digits)}×`
}

function fmtPx(val) {
  const n = fmtNum(val, 2)
  return n == null ? '—' : `${n} 元`
}

function fmtPxRange(pair) {
  if (!Array.isArray(pair) || pair.length !== 2 || pair[0] == null || pair[1] == null) return '—'
  if (samePair(pair)) return fmtPx(pair[0])
  return `${fmtNum(pair[0], 2)}–${fmtNum(pair[1], 2)} 元`
}

function fmtYi(val) {
  const n = fmtNum(val, 2)
  return n == null ? '—' : n
}

function fmtYiRange(pair) {
  if (!Array.isArray(pair) || pair.length !== 2 || pair[0] == null || pair[1] == null) return '—'
  if (samePair(pair)) return fmtYi(pair[0])
  return `${fmtNum(pair[0], 0)}–${fmtNum(pair[1], 0)}`
}

function fmtCagrRange(pair) {
  if (!Array.isArray(pair) || pair.length !== 2 || pair[0] == null || pair[1] == null) return '—'
  if (samePair(pair)) return fmtSigned(pair[0], 1, '0.0%')
  return `${fmtSigned(pair[0], 1, '0.0%')} ~ ${fmtSigned(pair[1], 1, '0.0%')}`
}

function fmtPlainRange(pair) {
  if (!Array.isArray(pair) || pair.length !== 2 || pair[0] == null || pair[1] == null) return '—'
  if (samePair(pair)) return fmtPlainPct(pair[0])
  return `${fmtPlainPct(pair[0])}–${fmtPlainPct(pair[1])}`
}

function fmtVs(val) {
  if (val === null || val === undefined) return ''
  return `较现价 ${fmtSigned(val, 0, '0%')}`
}

function fmtVsRange(pair) {
  if (!Array.isArray(pair) || pair.length !== 2 || pair[0] == null || pair[1] == null) return ''
  if (samePair(pair)) return fmtVs(pair[0])
  return `较现价 ${fmtSigned(pair[0], 0, '0%')} ~ ${fmtSigned(pair[1], 0, '0%')}`
}

/** 有 assets/dossier.json 时抽出首页卡用的估值带；没有或不合用则返回 null，老研报保持原卡片。 */
export function valuationView(dossier) {
  const va = dossier?.valuation_anchor
  const sc = va?.three_scenarios
  if (!va?.price || !va?.implied || !sc?.floor || !sc?.likely || !sc?.best) return null
  const close = Number(va.price.close_yuan)
  const floorPx = Number(sc.floor.coord_price_yuan)
  const likely = sc.likely.coord_price_yuan_range || []
  const best = sc.best.coord_price_yuan_range || []
  if (!(close > 0) || !(floorPx > 0) || likely.length !== 2 || best.length !== 2) return null
  const pts = [close, floorPx, ...likely, ...best].map(Number).filter((v) => v > 0)
  const pMin = Math.min(...pts)
  const pMax = Math.max(...pts)
  const span = Math.max(pMax - pMin, 1)
  const lo = Math.max(0, pMin - span * 0.14)
  const hi = pMax + span * 0.14
  const tot = Math.max(hi - lo, 1)
  const pct = (v) => Math.round(Math.min(97, Math.max(3, ((v - lo) / tot) * 100)) * 100) / 100
  const pLo = pct(Number(likely[0]))
  const pHi = pct(Number(likely[1]))
  const bLo = pct(Number(best[0]))
  const bHi = pct(Number(best[1]))
  let hit = ''
  if (close <= floorPx) hit = 'floor'
  else if (close >= Number(likely[0]) && close <= Number(likely[1])) hit = 'likely'
  else if (close >= Number(best[0]) && close <= Number(best[1])) hit = 'best'
  const horizon = Number(va.implied.horizon_years) || 10
  const r = Number(va.implied.unified_r_pct)
  const rStr = Number.isFinite(r) ? String(r).replace(/\.0$/, '') : ''
  const isArithmetic = va.implied.ramp_shape === 'arithmetic' || va.implied.cagr_total_pct == null
  const cagrMain = va.implied.cagr_main_pct
  const e0 = va.implied.e0_total_yi
  let head
  if (isArithmetic) {
    const arithBits = [`${horizon} 年从零等差爬坡`]
    if (va.implied.multiple != null) arithBits.push(`${va.implied.multiple_label || '极限'}档 ${Number(va.implied.multiple).toFixed(2)}×`)
    head = `${rStr}% 尺子现价押注：${fmtYi(va.implied.terminal_total_yi)} 亿元（${arithBits.join(' · ')}）`
  } else {
    const headBits = [`${fmtSigned(va.implied.cagr_total_pct, 1, '0.0%')}`]
    if (cagrMain != null) headBits.push(`主业 ${fmtSigned(cagrMain, 1, '0.0%')}`)
    if (e0 != null) headBits.push(`起点 ${fmtYi(e0)} 亿`)
    head = `${rStr}% 尺子现价押注：${fmtYi(va.implied.terminal_total_yi)} 亿元（${horizon} 年净利年化 ${headBits.join(' · ')}）`
  }
  const pe = fmtMult(va.price.pe_ttm, 2)
  const pb = fmtMult(va.price.pb, 2)
  const div = va.yields?.dividend_yield_pct
  const pePbRow = (peVal, pbVal) => (peVal === '—' ? ['今日 PB', pbVal] : ['今日 PE / PB', `${peVal} / ${pbVal}`])
  const floorRows = []
  if (sc.floor.cagr_total_pct != null) floorRows.push([`${horizon} 年净利年化`, fmtSigned(sc.floor.cagr_total_pct, 1, '0.0%')])
  floorRows.push(
    [`今日 ${r}% 坐标价`, fmtPx(sc.floor.coord_price_yuan)],
    pePbRow(fmtMult(sc.floor.coord_pe_ttm, 2), fmtMult(sc.floor.coord_pb, 2)),
    [`${horizon} 年后价值价 (10×)`, fmtPx(sc.floor.terminal_price_yuan)],
    [`现价持 ${horizon} 年年化`, fmtPlainPct(sc.floor.hold_irr_pct)],
  )
  const rangeRows = (tierSc) => {
    const out = []
    if (Array.isArray(tierSc.cagr_total_pct_range) && tierSc.cagr_total_pct_range[0] != null) {
      out.push([`${horizon} 年净利年化`, fmtCagrRange(tierSc.cagr_total_pct_range)])
    }
    out.push(
      [`今日 ${r}% 坐标价`, fmtPxRange(tierSc.coord_price_yuan_range)],
      pePbRow(fmtMultRange(tierSc.coord_pe_ttm_range, 1), fmtMultRange(tierSc.coord_pb_range, 2)),
      [`${horizon} 年后价值价 (10×)`, fmtPxRange(tierSc.terminal_price_yuan_range)],
      [`现价持 ${horizon} 年年化`, fmtPlainRange(tierSc.hold_irr_pct_range)],
    )
    return out
  }
  return {
    pe,
    pb,
    dividend: div == null ? '' : `${Number(div).toFixed(2)}%`,
    rewrite: String(dossier?.verdict?.rewrite_direction || ''),
    head,
    zeroGrowth: va.yields?.zero_growth_return_pct == null ? '' : `${Number(va.yields.zero_growth_return_pct).toFixed(2)}%`,
    ruler: {
      floor: pct(floorPx),
      likelyLeft: pLo,
      likelyWidth: Math.round(Math.max(1.8, pHi - pLo) * 100) / 100,
      bestLeft: bLo,
      bestWidth: Math.round(Math.max(1.8, bHi - bLo) * 100) / 100,
      now: pct(close),
    },
    tiers: [
      {
        key: 'floor',
        name: '底线（最稳妥）',
        aside: fmtVs(sc.floor.vs_price_pct),
        profit: fmtYi(sc.floor.terminal_total_yi),
        hit: hit === 'floor',
        rows: floorRows,
      },
      {
        key: 'likely',
        name: '理性（最可能）',
        aside: hit === 'likely' ? '现价落点' : fmtVsRange(sc.likely.vs_price_pct_range),
        profit: fmtYiRange(sc.likely.terminal_total_yi_range),
        hit: hit === 'likely',
        rows: rangeRows(sc.likely),
      },
      {
        key: 'best',
        name: '极限（最好）',
        aside: fmtVsRange(sc.best.vs_price_pct_range),
        profit: fmtYiRange(sc.best.terminal_total_yi_range),
        hit: hit === 'best',
        rows: rangeRows(sc.best),
      },
    ],
  }
}

function readValuation(setDir) {
  const file = path.join(setDir, 'assets', 'dossier.json')
  if (!fs.existsSync(file)) return null
  let dossier
  try {
    dossier = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (err) {
    throw new Error(`${path.basename(setDir)}: assets/dossier.json 不是合法 JSON（${err.message}）`)
  }
  return valuationView(dossier)
}

export function readReport(setDir) {
  const slug = path.basename(setDir)
  const indexFile = path.join(setDir, 'index.html')
  if (!fs.existsSync(indexFile)) throw new Error(`${slug}: 缺少 index.html`)
  const indexHtml = fs.readFileSync(indexFile, 'utf8')
  const fields = extractReportFields(readIntroHtml(setDir, indexHtml, slug), slug)
  const { company, code, stance, priceDate, finalPrice, priceUnit, marketCap, capUnit, thesis, pages } = fields
  const { industry, updatedAt } = readReportMeta(setDir)
  const updatedDate = updatedAt ? updatedAt.slice(0, 10) : priceDate
  const valuation = readValuation(setDir)
  return { slug, company, code, industry, stance, tone: stanceTone(stance), priceDate, updatedAt, updatedDate, finalPrice, priceUnit, marketCap, capUnit, thesis, pages, valuation }
}

const sortKey = (r) => r.updatedAt || `${r.priceDate}T00:00:00+08:00`

/** 更新时间降序（缺 updatedAt 按价格时点当天北京时间 00:00）；同刻按价格时点降序，再按代码升序。 */
export function sortReports(reports) {
  return [...reports].sort((a, b) => {
    const ka = sortKey(a)
    const kb = sortKey(b)
    if (ka !== kb) return ka < kb ? 1 : -1
    if (a.priceDate !== b.priceDate) return a.priceDate < b.priceDate ? 1 : -1
    return a.code < b.code ? -1 : a.code > b.code ? 1 : 0
  })
}

/** 取 CSS 里第一个 :root 块的全部 --* 声明，返回 [名, 值] 数组。 */
export function extractRootVars(css) {
  const clean = String(css || '').replace(/\/\*[\s\S]*?\*\//g, '')
  const block = clean.match(/:root\s*\{([^}]*)\}/)
  if (!block) return []
  const vars = []
  for (const m of block[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) vars.push([m[1], m[2].trim()])
  return vars
}

export function listReportDirs(publicHtmlDir = PUBLIC_HTML_DIR) {
  if (!fs.existsSync(publicHtmlDir)) return []
  return fs
    .readdirSync(publicHtmlDir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && e.name.startsWith('report-'))
    .map((e) => path.join(publicHtmlDir, e.name))
    .sort()
}

export function loadReports(publicHtmlDir = PUBLIC_HTML_DIR) {
  const reports = sortReports(listReportDirs(publicHtmlDir).map(readReport))
  let cssVars = []
  if (reports.length) {
    const cssFile = path.join(publicHtmlDir, reports[0].slug, 'assets', 'report.css')
    if (!fs.existsSync(cssFile)) throw new Error(`${reports[0].slug}: 缺少 assets/report.css`)
    cssVars = extractRootVars(fs.readFileSync(cssFile, 'utf8'))
    if (!cssVars.length) throw new Error(`${reports[0].slug}: assets/report.css 没有 :root 变量`)
  }
  return { reports, cssVars }
}

const SITE_TOKEN_MAP = [
  ['--vp-c-bg', 'var(--bg)'],
  ['--vp-c-bg-alt', 'var(--muted-warm)'],
  ['--vp-c-bg-soft', 'var(--muted)'],
  ['--vp-c-bg-elv', 'var(--card)'],
  ['--vp-c-text-1', 'var(--fg)'],
  ['--vp-c-text-2', 'var(--fg-muted)'],
  ['--vp-c-text-3', 'var(--fg-subtle)'],
  ['--vp-c-divider', 'var(--border)'],
  ['--vp-c-gutter', 'var(--border)'],
  ['--vp-c-border', 'var(--border-strong)'],
  ['--vp-c-brand-1', 'var(--primary)'],
  ['--vp-c-brand-3', 'var(--primary)'],
  ['--vp-c-brand-2', 'var(--primary-hover)'],
  ['--vp-c-brand-soft', 'var(--primary-soft)'],
  ['--blog-link', 'var(--primary)'],
  ['--blog-cat-invest', 'var(--primary)'],
  ['--blog-link-visited', 'var(--primary-hover)'],
  ['--blog-cat-life', 'var(--slate)'],
  ['--vp-nav-bg-color', 'var(--bg)'],
  ['--vp-nav-screen-bg-color', 'var(--bg)'],
]

/**
 * 全站样式变量：把研报 :root 变量映射成 VitePress / 站点 token。
 * 入参是 loadReports().cssVars（[名, 值] 数组）；为空返回 ''。
 * 输出三块：html:not(.dark)、html:root、html.dark（特异性均高于 style.css 的 :root / .dark）。
 */
export function siteTokenCss(cssVars) {
  if (!Array.isArray(cssVars) || !cssVars.length) return ''
  for (const [name, value] of cssVars) {
    if (!String(name).startsWith('--')) throw new Error(`研报变量名不以 -- 开头：${name}`)
    if (String(value).includes('<')) throw new Error(`研报变量值含 "<"：${name}`)
  }
  const decl = (pairs) => pairs.map(([k, v]) => `${k}: ${v};`).join(' ')
  const light = decl([...cssVars, ...SITE_TOKEN_MAP])
  const primary = cssVars.find(([k]) => k === '--primary')
  const shared = decl([
    ...cssVars.filter(([k]) => k.startsWith('--font-') || k === '--prose-max' || k === '--content-max'),
    ['--vp-font-family-base', 'var(--font-sans)'],
    ['--vp-font-family-mono', 'var(--font-mono)'],
  ])
  const blocks = [`html:not(.dark) { ${light} }`, `html:root { ${shared} }`]
  if (primary) {
    const P = primary[1]
    blocks.push(
      `html.dark { ${decl([
        ['--vp-c-brand-1', `color-mix(in srgb, ${P} 55%, white)`],
        ['--vp-c-brand-2', `color-mix(in srgb, ${P} 70%, white)`],
        ['--vp-c-brand-3', 'var(--vp-c-brand-1)'],
        ['--vp-c-brand-soft', `color-mix(in srgb, ${P} 18%, transparent)`],
        ['--blog-link', 'var(--vp-c-brand-1)'],
        ['--blog-link-visited', 'var(--vp-c-brand-2)'],
        ['--blog-cat-invest', 'var(--vp-c-brand-1)'],
      ])} }`,
    )
  }
  return blocks.join('\n')
}
