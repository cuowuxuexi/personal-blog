import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadReports } from './research-reports.mjs'

/**
 * 深度专题元数据（只在 Node 端用）：docs/专题/topics.json。
 * 任一条不合规就抛错，报出下标与字段。
 */

const DOCS_DIR = path.resolve(fileURLToPath(new URL('..', import.meta.url)))
const TOPICS_FILE = path.join(DOCS_DIR, '专题', 'topics.json')
const PUBLIC_DIR = path.join(DOCS_DIR, 'public')

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function isRealDate(s) {
  const [y, m, d] = s.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d))
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d
}

function bad(index, field, reason) {
  return new Error(`topics.json 第 ${index} 条（下标 ${index}）字段「${field}」${reason}`)
}

export function normalizeTopics(list, reports = [], { publicRoot = PUBLIC_DIR } = {}) {
  if (!Array.isArray(list)) throw new Error('topics.json 必须是数组')
  const byCode = new Map(reports.map((r) => [String(r.code).toUpperCase(), r]))
  const rows = list.map((raw, i) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw bad(i, '条目', '必须是对象')
    const { title, summary, date, industry, readingTime, cover, href, reports: relCodes } = raw
    if (typeof title !== 'string' || !title.trim()) throw bad(i, 'title', '必须是非空字符串')
    if (typeof summary !== 'string' || !summary.trim()) throw bad(i, 'summary', '必须是非空字符串')
    if (typeof date !== 'string' || !DATE_RE.test(date) || !isRealDate(date)) {
      throw bad(i, 'date', '必须是 YYYY-MM-DD')
    }
    if (typeof industry !== 'string' || !industry.trim()) throw bad(i, 'industry', '必须是非空字符串')
    if (typeof readingTime !== 'string' || !readingTime.trim()) throw bad(i, 'readingTime', '必须是非空字符串')
    if (typeof cover !== 'string' || !cover.startsWith('/images/topics/')) {
      throw bad(i, 'cover', '必须以 /images/topics/ 开头')
    }
    const coverAbs = path.resolve(publicRoot, '.' + cover)
    const coverBase = path.resolve(publicRoot, 'images', 'topics') + path.sep
    if (!coverAbs.startsWith(coverBase)) throw bad(i, 'cover', `不得越出 /images/topics/：${cover}`)
    if (!fs.existsSync(coverAbs) || !fs.statSync(coverAbs).isFile()) {
      throw bad(i, 'cover', `指向的文件不存在：${cover}`)
    }
    if (typeof href !== 'string' || !href.startsWith('/html/') || !href.endsWith('/index.html')) {
      throw bad(i, 'href', '必须是以 /html/ 开头、/index.html 结尾的独立专题页路径')
    }
    const hrefAbs = path.resolve(publicRoot, '.' + href)
    const htmlBase = path.resolve(publicRoot, 'html') + path.sep
    if (!hrefAbs.startsWith(htmlBase)) throw bad(i, 'href', `不得越出 /html/：${href}`)
    if (!fs.existsSync(hrefAbs) || !fs.statSync(hrefAbs).isFile()) {
      throw bad(i, 'href', `指向的文件不存在：${href}`)
    }

    const out = {
      title: title.trim(),
      summary: summary.trim(),
      date,
      industry: industry.trim(),
      readingTime: readingTime.trim(),
      cover,
      href,
      relatedReports: [],
    }
    if (relCodes !== undefined) {
      if (!Array.isArray(relCodes)) throw bad(i, 'reports', '必须是代码数组')
      for (const code of relCodes) {
        const hit = typeof code === 'string' ? byCode.get(code.toUpperCase()) : undefined
        if (!hit) throw bad(i, 'reports', `对不上已落地研报：${code}`)
        out.relatedReports.push({ code: hit.code, slug: hit.slug, company: hit.company })
      }
    }
    return out
  })

  return rows.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1
    return a.title < b.title ? -1 : a.title > b.title ? 1 : 0
  })
}

export function loadTopics(file = TOPICS_FILE) {
  if (!fs.existsSync(file)) return []
  let list
  try {
    list = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (err) {
    throw new Error(`读取 ${file} 失败：${err.message}`)
  }
  return normalizeTopics(list, loadReports().reports)
}
