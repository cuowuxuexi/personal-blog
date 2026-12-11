import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { normalizeTopics } from './topics.mjs'

const REPORTS = [
  { code: '3690.HK', slug: 'report-3690-hk', company: '美团' },
  { code: 'COST.O', slug: 'report-cost-o', company: '好市多' },
]

function makeRoot() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'topic-test-'))
  fs.mkdirSync(path.join(root, 'images', 'topics', 'demo'), { recursive: true })
  fs.writeFileSync(path.join(root, 'images', 'topics', 'demo', 'cover.jpg'), '')
  fs.mkdirSync(path.join(root, 'html', 'demo-topic'), { recursive: true })
  fs.writeFileSync(path.join(root, 'html', 'demo-topic', 'index.html'), '<html></html>')
  return root
}

const GOOD = {
  title: '零售专题',
  summary: '一句话摘要',
  date: '2026-12-11',
  industry: '零售',
  readingTime: '14 分钟',
  cover: '/images/topics/demo/cover.jpg',
  href: '/html/demo-topic/index.html',
  reports: ['3690.HK', 'COST.O'],
}

test('合规专题条目通过并补齐关联研报', () => {
  const root = makeRoot()
  try {
    const [row] = normalizeTopics([GOOD], REPORTS, { publicRoot: root })
    assert.equal(row.title, '零售专题')
    assert.equal(row.relatedReports.length, 2)
    assert.equal(row.relatedReports[0].slug, 'report-3690-hk')
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('缺文件、越界路径与无效研报代码均报错', () => {
  const root = makeRoot()
  try {
    assert.throws(() => normalizeTopics([{ ...GOOD, cover: '/images/topics/demo/none.jpg' }], REPORTS, { publicRoot: root }), /「cover」/)
    assert.throws(() => normalizeTopics([{ ...GOOD, href: '/html/none/index.html' }], REPORTS, { publicRoot: root }), /「href」/)
    assert.throws(() => normalizeTopics([{ ...GOOD, reports: ['000000.SZ'] }], REPORTS, { publicRoot: root }), /「reports」/)
    assert.throws(() => normalizeTopics([{ ...GOOD, date: '2026-02-30' }], REPORTS, { publicRoot: root }), /「date」/)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})
