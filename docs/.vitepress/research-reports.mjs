import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * 研报集元数据提取（只在 Node 端用）。
 * 研报集 = docs/public/html/report-<slug>/，引言页结构以牧原六页为准。
 * 任何字段取不到就抛错，报出 slug 与字段名，不静默留空。
 */

const PUBLIC_HTML_DIR = path.resolve(fileURLToPath(new URL('../public/html', import.meta.url)))
const CARD_COPY_FILE = path.resolve(fileURLToPath(new URL('./report-card-copy.json', import.meta.url)))

function loadCardCopyMap() {
  try {
    return JSON.parse(fs.readFileSync(CARD_COPY_FILE, 'utf8'))
  } catch {
    return {}
  }
}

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
  const cardThesis = typeof meta?.cardThesis === 'string' ? meta.cardThesis.trim() : ''
  return { industry, updatedAt, cardThesis }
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

function fmtShortPx(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '—'
  const n = Number(val)
  return n >= 100 ? n.toFixed(1).replace(/\.0$/, '') : n.toFixed(1)
}

function fmtShortPxRange(pair) {
  if (!Array.isArray(pair) || pair.length !== 2 || pair[0] == null || pair[1] == null) return '—'
  if (samePair(pair)) return fmtShortPx(pair[0])
  return `${Math.round(Number(pair[0]))}–${Math.round(Number(pair[1]))}`
}

function fmtRatio(impliedYi, tierYi) {
  const imp = Number(impliedYi)
  const t = Number(tierYi)
  if (!(imp > 0) || !(t > 0)) return ''
  return `现价押其 ${(imp / t).toFixed(2)}×`
}

function fmtRatioRange(impliedYi, pair) {
  const imp = Number(impliedYi)
  if (!(imp > 0) || !Array.isArray(pair) || pair.length !== 2 || !(Number(pair[0]) > 0) || !(Number(pair[1]) > 0)) return ''
  if (samePair(pair)) return fmtRatio(imp, pair[0])
  const lo = imp / Number(pair[1])
  const hi = imp / Number(pair[0])
  return `现价押其 ${lo.toFixed(2)}–${hi.toFixed(2)}×`
}

function extraNum(extras, keys) {
  if (!Array.isArray(extras)) return null
  for (const key of keys) {
    const item = extras.find((e) => e?.key === key)
    if (item && item.value !== null && item.value !== undefined && !Number.isNaN(Number(item.value))) {
      return Number(item.value)
    }
  }
  return null
}

function extractDualListing(dossier) {
  const hkCode = String(dossier?.identity?.hk_code || '').trim()
  const va = dossier?.valuation_anchor
  const extras = dossier?.extras || []
  const close = Number(va?.price?.close_yuan)
  const cap = Number(va?.price?.market_cap_yi)
  const hkPrice = extraNum(extras, ['港股收盘价', 'H股收盘价'])
  const premiumPct = extraNum(extras, ['A对港溢价', 'AH折价', 'AH溢价'])
  if (!hkCode || premiumPct === null) return null

  const factor = 1 + premiumPct / 100
  if (!(factor > 0)) return null
  const hkCapRaw = extraNum(extras, ['总市值_港', 'H股总市值']) ?? (cap > 0 ? cap / factor : null)
  const hkCloseYuan = close > 0 ? Math.round((close / factor) * 100) / 100 : null
  const hkImpliedYi = extraNum(extras, ['押的含息_港_10'])

  let floorRet = extraNum(extras, ['底线_回报_港'])
  let likelyRet = extraNum(extras, ['理性_回报_港'])
  let bestRet = extraNum(extras, ['极限_回报_港'])
  const summary = String(dossier?.verdict?.one_line_summary || '')
  const retMatch = summary.match(/港股\s*([\d.]+)%\s*\/\s*([\d.]+)%\s*\/\s*([\d.]+)%/)
  if (retMatch) {
    if (floorRet === null) floorRet = Number(retMatch[1])
    if (likelyRet === null) likelyRet = Number(retMatch[2])
    if (bestRet === null) bestRet = Number(retMatch[3])
  }

  let premiumNote = ''
  if (cap > 0 && hkCapRaw > 0) {
    const diff = Math.round(Math.abs(cap - hkCapRaw))
    const diffStr = diff.toLocaleString('en-US')
    premiumNote = cap >= hkCapRaw ? `A 股贵 ${diffStr} 亿元` : `A 股折价 ${diffStr} 亿元`
  }

  return {
    hkCode,
    hkPrice: hkPrice != null ? fmtNum(hkPrice, 2) : '—',
    hkMarketCap: hkCapRaw != null ? fmtNum(hkCapRaw, 2) : '—',
    premiumPct,
    premiumText: fmtSigned(premiumPct, 2, '0.00%'),
    premiumNote,
    hkCloseYuan,
    hkImpliedYi: hkImpliedYi != null ? fmtYi(hkImpliedYi) : '',
    hkImpliedRaw: hkImpliedYi,
    hkReturns: {
      floor: floorRet != null ? `港股 ${fmtPlainPct(floorRet)}` : '',
      likely: likelyRet != null ? `港股 ${fmtPlainPct(likelyRet)}` : '',
      best: bestRet != null ? `港股 ${fmtPlainPct(bestRet)}` : '',
    },
  }
}

function buildAutoAnchors(dossier, valuation) {
  const v = dossier?.verdict || {}
  const imp = dossier?.valuation_anchor?.implied || {}
  const pillars = Array.isArray(dossier?.hypothesis?.pillars) ? dossier.hypothesis.pillars : []
  const signals = Array.isArray(dossier?.signals) ? dossier.signals : []
  const fragile = pillars.find((p) => p?.fragile) || pillars[0]
  const sig = signals[0]

  const firstClause = (text, maxLen = 28) => {
    const s = String(text || '').replace(/（[^）]*）/g, '').trim()
    const part = s.split(/[。；;\n]/)[0].trim()
    return part.length > maxLen ? `${part.slice(0, maxLen)}…` : part
  }

  const impYi = Number(imp.terminal_total_yi)
  const impRound = impYi > 0 ? Math.round(impYi).toLocaleString('en-US') : '—'
  const dual = valuation?.dual
  let betV = `${impRound} 亿 · ${v.position_tag || '统一尺子'}`
  let betD = ''
  if (dual?.hkImpliedRaw > 0) {
    const hkRound = Math.round(dual.hkImpliedRaw).toLocaleString('en-US')
    betV = `A 股 ${impRound} 亿 · 港股 ${hkRound} 亿`
    const bestHi = Number(dossier?.valuation_anchor?.three_scenarios?.best?.terminal_total_yi_range?.[1])
    if (bestHi > 0) {
      betD = `分别为极限档的 ${(impYi / bestHi).toFixed(2)}× / ${(dual.hkImpliedRaw / bestHi).toFixed(2)}×`
    }
  } else if (imp.multiple_vs_e0_main != null && imp.cagr_total_pct != null) {
    betD = `起点 ${Number(imp.multiple_vs_e0_main).toFixed(2)}× · 净利年化 ${fmtSigned(imp.cagr_total_pct, 1, '0.0%')}`
  } else {
    betD = `${Number(imp.horizon_years) || 10} 年从零等差爬坡`
  }

  const fragileV = fragile?.name ? String(fragile.name).trim() : '核心前提'
  const fragileD = fragile?.risk ? firstClause(fragile.risk, 26) : ''

  const rewriteV = String(v.rewrite_direction || '待观测')
  const rewriteD = sig ? `${String(sig.window || '').split('（')[0].trim()} · ${firstClause(sig.indicator, 18)}` : ''

  return [
    { k: '现价押注（10% 尺子）', v: betV, d: betD },
    { k: '最脆弱支柱', v: fragileV, d: fragileD },
    { k: '改写与近端窗口', v: rewriteV, d: rewriteD },
  ]
}

function defaultCardThesis(dossier, fallbackThesis) {
  const explicit = String(dossier?.verdict?.card_thesis || '').trim()
  if (explicit) return explicit
  const conflict = String(dossier?.verdict?.core_conflict || '').trim()
  if (conflict) {
    const first = conflict.split('。')[0].trim()
    if (first && first.length <= 120) return `${first}。`
  }
  return fallbackThesis
}

/**
 * 第一性纯净永续 DCF 估值带（有 assets/dossier.json 时抽出；老研报返回 null）。
 * 砍掉硬编码 10× 退出价与扭曲的 hold_irr_pct，每档统一四列对称口径：
 * 情景档位 → 10 年后稳态利润 → 10% 尺子坐标价（与偏离）→ 现价长期回报（纯净永续 DCF）。
 */
export function valuationView(dossier) {
  const va = dossier?.valuation_anchor
  const sc = va?.three_scenarios
  if (!va?.price || !va?.implied || !sc?.floor || !sc?.likely || !sc?.best) return null
  const close = Number(va.price.close_yuan)
  const floorPx = Number(sc.floor.coord_price_yuan)
  const likely = sc.likely.coord_price_yuan_range || []
  const best = sc.best.coord_price_yuan_range || []
  if (!(close > 0) || !(floorPx > 0) || likely.length !== 2 || best.length !== 2) return null

  const dual = extractDualListing(dossier)
  const pts = [close, floorPx, ...likely, ...best]
  if (dual?.hkCloseYuan > 0) pts.push(dual.hkCloseYuan)
  const validPts = pts.map(Number).filter((v) => v > 0)
  const pMin = Math.min(...validPts)
  const pMax = Math.max(...validPts)
  const span = Math.max(pMax - pMin, 1)
  const lo = Math.max(0, pMin - span * 0.14)
  const hi = pMax + span * 0.14
  const tot = Math.max(hi - lo, 1)
  const pct = (v) => Math.round(Math.min(94, Math.max(6, ((v - lo) / tot) * 100)) * 100) / 100

  const pLo = pct(Number(likely[0]))
  const pHi = pct(Number(likely[1]))
  const bLo = pct(Number(best[0]))
  const bHi = pct(Number(best[1]))
  const likelyIsPoint = samePair(likely)
  const bestIsPoint = samePair(best)
  const nowPos = pct(close)
  const hkPos = dual?.hkCloseYuan > 0 ? pct(dual.hkCloseYuan) : null

  let hit = ''
  if (close <= floorPx) hit = 'floor'
  else if (close >= Number(likely[0]) && close <= Number(likely[1])) hit = 'likely'
  else if (close >= Number(best[0]) && close <= Number(best[1])) hit = 'best'

  const horizon = Number(va.implied.horizon_years) || 10
  const r = Number(va.implied.unified_r_pct)
  const rNum = Number.isFinite(r) ? r : 10
  const rStr = Number.isFinite(r) ? String(r).replace(/\.0$/, '') : '10'
  const isArithmetic = va.implied.ramp_shape === 'arithmetic' || va.implied.cagr_total_pct == null
  const impYi = Number(va.implied.terminal_total_yi)
  const cagrMain = va.implied.cagr_main_pct
  const e0 = va.implied.e0_total_yi
  const qVal = va.implied.q_primary != null ? Number(va.implied.q_primary).toFixed(2) : ''

  let head
  if (isArithmetic) {
    const arithBits = [`从零等差 ${horizon} 年`]
    if (qVal) arithBits.push(`q=${qVal}`)
    const mult = va.implied.multiple ?? va.implied.multiple_vs_e0_main
    if (!dual?.hkImpliedYi && mult != null) arithBits.push(`${va.implied.multiple_label || '极限'}档 ${Number(mult).toFixed(2)}×`)
    const betPart = dual?.hkImpliedYi
      ? `A 股 ${fmtYi(impYi)} 亿元 · 港股 ${dual.hkImpliedYi} 亿元`
      : `${fmtYi(impYi)} 亿元`
    head = `${rStr}% 统一尺子现价押注：${betPart}（${arithBits.join(' · ')}）`
  } else {
    const headBits = []
    if (e0 != null) headBits.push(`起点 ${fmtYi(e0)} 亿`)
    headBits.push(`${horizon} 年净利年化 ${fmtSigned(va.implied.cagr_total_pct, 1, '0.0%')}`)
    if (cagrMain != null) headBits.push(`主业 ${fmtSigned(cagrMain, 1, '0.0%')}`)
    head = `${rStr}% 统一尺子现价押注：${fmtYi(impYi)} 亿元（${headBits.join(' · ')}）`
  }

  const cashYi = va.implied.excess_cash_yi != null ? Math.round(Number(va.implied.excess_cash_yi)).toLocaleString('en-US') : ''
  const metaRight = cashYi
    ? `超额现金 ${cashYi} 亿永留`
    : va.yields?.zero_growth_return_pct != null
      ? `零增长现价回报 ${Number(va.yields.zero_growth_return_pct).toFixed(2)}%`
      : ''

  const pe = fmtMult(va.price.pe_ttm, 2)
  const pb = fmtMult(va.price.pb, 2)
  const div = va.yields?.dividend_yield_pct
  const divBuyback = va.yields?.dividend_buyback_yield_pct

  const floorRetNum = sc.floor.implied_return_pct != null ? Number(sc.floor.implied_return_pct) : null
  const likelyRetPair = sc.likely.implied_return_pct_range || []
  const bestRetPair = sc.best.implied_return_pct_range || []

  const isLowRet = (val) => {
    if (Array.isArray(val)) {
      const hiVal = val[1] ?? val[0]
      return hiVal != null && Number(hiVal) < rNum - 0.5
    }
    return val != null && Number(val) < rNum - 0.5
  }

  const tiers = [
    {
      key: 'floor',
      name: '底线 · 最稳妥',
      hit: hit === 'floor',
      posNote: hit === 'floor' ? '现价落点' : fmtRatio(impYi, sc.floor.terminal_total_yi),
      profit: fmtYi(sc.floor.terminal_total_yi),
      profitSub: sc.floor.cagr_total_pct != null ? `${horizon} 年年化 ${fmtSigned(sc.floor.cagr_total_pct, 1, '0.0%')}` : `从零等差 ${horizon} 年`,
      coordPrice: fmtPx(sc.floor.coord_price_yuan),
      vsPrice: fmtVs(sc.floor.vs_price_pct),
      returnPct: fmtPlainPct(floorRetNum),
      returnLow: isLowRet(floorRetNum),
      hkReturn: dual?.hkReturns?.floor || '',
    },
    {
      key: 'likely',
      name: '理性 · 最可能',
      hit: hit === 'likely',
      posNote: hit === 'likely' ? '现价落点' : fmtRatioRange(impYi, sc.likely.terminal_total_yi_range),
      profit: fmtYiRange(sc.likely.terminal_total_yi_range),
      profitSub:
        Array.isArray(sc.likely.cagr_total_pct_range) && sc.likely.cagr_total_pct_range[0] != null
          ? `年化 ${fmtCagrRange(sc.likely.cagr_total_pct_range)}`
          : `从零等差 ${horizon} 年`,
      coordPrice: fmtPxRange(sc.likely.coord_price_yuan_range),
      vsPrice: fmtVsRange(sc.likely.vs_price_pct_range),
      returnPct: fmtPlainRange(likelyRetPair),
      returnLow: isLowRet(likelyRetPair),
      hkReturn: dual?.hkReturns?.likely || '',
    },
    {
      key: 'best',
      name: '极限 · 最好',
      hit: hit === 'best',
      posNote: hit === 'best' ? '现价落点' : fmtRatioRange(impYi, sc.best.terminal_total_yi_range),
      profit: fmtYiRange(sc.best.terminal_total_yi_range),
      profitSub:
        Array.isArray(sc.best.cagr_total_pct_range) && sc.best.cagr_total_pct_range[0] != null
          ? `年化 ${fmtCagrRange(sc.best.cagr_total_pct_range)}`
          : `从零等差 ${horizon} 年`,
      coordPrice: fmtPxRange(sc.best.coord_price_yuan_range),
      vsPrice: fmtVsRange(sc.best.vs_price_pct_range),
      returnPct: fmtPlainRange(bestRetPair),
      returnLow: isLowRet(bestRetPair),
      hkReturn: dual?.hkReturns?.best || '',
    },
  ]

  const result = {
    pe,
    pb,
    dividend: div == null ? '' : `${Number(div).toFixed(2)}%`,
    dividendBuyback: divBuyback == null ? '' : `${Number(divBuyback).toFixed(1)}%`,
    rewrite: String(dossier?.verdict?.rewrite_direction || ''),
    head,
    metaRight,
    zeroGrowth: va.yields?.zero_growth_return_pct == null ? '' : `${Number(va.yields.zero_growth_return_pct).toFixed(2)}%`,
    horizon,
    rStr,
    dual,
    ruler: {
      floor: pct(floorPx),
      floorLabel: `底线 ${fmtShortPx(floorPx)}`,
      likelyLeft: pLo,
      likelyWidth: Math.round(Math.max(1.8, pHi - pLo) * 100) / 100,
      likelyMid: Math.round(((pLo + pHi) / 2) * 100) / 100,
      likelyIsPoint,
      likelyLabel: `理性 ${fmtShortPxRange(likely)}`,
      bestLeft: bLo,
      bestWidth: Math.round(Math.max(1.8, bHi - bLo) * 100) / 100,
      bestMid: Math.round(((bLo + bHi) / 2) * 100) / 100,
      bestIsPoint,
      bestLabel: `极限 ${fmtShortPxRange(best)}`,
      now: nowPos,
      nowLabel: `${dual ? 'A 现价' : '现价'} ${fmtShortPx(close)}`,
      nowAboveBest: close > Number(best[1]),
      hkPos,
      hkLabel: dual?.hkCloseYuan > 0 ? `H 折算 ${fmtShortPx(dual.hkCloseYuan)}` : '',
    },
    tiers,
  }
  return result
}

function readDossier(setDir) {
  const file = path.join(setDir, 'assets', 'dossier.json')
  if (!fs.existsSync(file)) return null
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (err) {
    throw new Error(`${path.basename(setDir)}: assets/dossier.json 不是合法 JSON（${err.message}）`)
  }
}

export function readReport(setDir) {
  const slug = path.basename(setDir)
  const indexFile = path.join(setDir, 'index.html')
  if (!fs.existsSync(indexFile)) throw new Error(`${slug}: 缺少 index.html`)
  const indexHtml = fs.readFileSync(indexFile, 'utf8')
  const fields = extractReportFields(readIntroHtml(setDir, indexHtml, slug), slug)
  const { company, code, stance, priceDate, finalPrice, priceUnit, marketCap, capUnit, thesis, pages } = fields
  const { industry, updatedAt, cardThesis: metaCardThesis } = readReportMeta(setDir)
  const updatedDate = updatedAt ? updatedAt.slice(0, 10) : priceDate
  const dossier = readDossier(setDir)
  const valuation = dossier ? valuationView(dossier) : null
  const copyMap = loadCardCopyMap()
  const copyOverride = copyMap[slug] || null
  const cardThesis =
    String(dossier?.verdict?.card_thesis || '').trim() ||
    metaCardThesis ||
    String(copyOverride?.cardThesis || '').trim() ||
    defaultCardThesis(dossier, thesis)
  const anchors = dossier
    ? Array.isArray(copyOverride?.anchors) && copyOverride.anchors.length === 3
      ? copyOverride.anchors
      : buildAutoAnchors(dossier, valuation)
    : []
  const hkCode = valuation?.dual?.hkCode || String(dossier?.identity?.hk_code || '').trim()
  return {
    slug,
    company,
    code,
    hkCode,
    industry,
    stance,
    tone: stanceTone(stance),
    priceDate,
    updatedAt,
    updatedDate,
    finalPrice,
    priceUnit,
    marketCap,
    capUnit,
    thesis,
    cardThesis,
    anchors,
    pages,
    valuation,
  }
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
