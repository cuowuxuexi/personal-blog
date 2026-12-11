import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { canReuseNodeModules, uncommittedBuildPaths, uncommittedSitePaths } from './publish-guonei.mjs'

test('publish:guonei 只把没提交的站点文件列出来提示，不再拦截', () => {
  assert.deepEqual(uncommittedSitePaths([
    ' M docs/投资/投研/医药/恒瑞医药/index.md',
    '?? .planning/投研标的上线/方案.md',
    ' M research-sources.local.yaml',
  ].join('\n')), [
    'docs/投资/投研/医药/恒瑞医药/index.md',
  ])
  assert.deepEqual(uncommittedSitePaths('?? package.json\n'), ['package.json'])
  assert.deepEqual(uncommittedSitePaths('R  docs/a.md -> docs/b.md\n'), ['docs/b.md'])
  assert.deepEqual(uncommittedSitePaths(''), [])
})

test('uncommittedBuildPaths 忽略与构建无关的测试脚本，但拦截 docs 与依赖改动', () => {
  assert.deepEqual(uncommittedBuildPaths([
    ' M scripts/land-report.test.mjs',
    ' M scripts/ship-report.mjs',
  ].join('\n')), [])
  assert.deepEqual(uncommittedBuildPaths([
    ' M scripts/land-report.test.mjs',
    ' M docs/投资/index.md',
    ' M pnpm-lock.yaml',
  ].join('\n')), ['docs/投资/index.md', 'pnpm-lock.yaml'])
})

test('canReuseNodeModules 在 lockfile 一致且主仓 node_modules 存在时返回 true', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'guonei-nm-test-'))
  try {
    const repo = path.join(base, 'repo')
    const tree = path.join(base, 'tree')
    fs.mkdirSync(path.join(repo, 'node_modules'), { recursive: true })
    fs.mkdirSync(tree, { recursive: true })
    fs.writeFileSync(path.join(repo, 'pnpm-lock.yaml'), 'lockfileVersion: 9\n')
    fs.writeFileSync(path.join(tree, 'pnpm-lock.yaml'), 'lockfileVersion: 9\n')
    assert.equal(canReuseNodeModules(repo, tree), true)
    fs.writeFileSync(path.join(tree, 'pnpm-lock.yaml'), 'lockfileVersion: 10\n')
    assert.equal(canReuseNodeModules(repo, tree), false)
  } finally {
    fs.rmSync(base, { recursive: true, force: true })
  }
})
