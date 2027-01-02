import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync, existsSync } from "node:fs"
import { execFileSync } from "node:child_process"
import { join, dirname } from "node:path"
import { fileURLToPath } from "node:url"
import { guides, guidePath } from "../scripts/guides.mjs"
import { branding } from "../src/branding.mjs"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
execFileSync(process.execPath, [join(root, "scripts", "generate-site.mjs")], { cwd: root })
const read = (p) => readFileSync(join(root, "public", p), "utf8")

test("主入口 meta 与 JSON-LD 反映现有功能，去掉过时文案", () => {
  const html = read("index.html")
  assert.doesNotMatch(html, /页面不计算热量|页面不计算卡路里/)
  for (const word of ["本周热量池", "高蛋白补救", "体重 7 日均线", "每份热量", "不提供医疗建议"]) {
    assert.ok(branding.description.includes(word), word)
  }
  const desc = html.match(/<meta name="description" content="([^"]+)">/)[1]
  assert.equal(desc, branding.description)
  assert.ok(html.includes(`<meta property="og:description" content="${branding.description}">`))
  assert.ok(html.includes(`<meta name="twitter:description" content="${branding.description}">`))
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1])
  assert.equal(ld["@type"], "WebApplication")
  assert.equal(ld.description, branding.description)
  for (const g of guides) assert.ok(html.includes(`href="${guidePath(g.slug)}"`), g.slug)
})

test("4 个静态指南页：独立 title/description/canonical、互链与 CTA", () => {
  assert.equal(guides.length, 4)
  const titles = new Set()
  for (const g of guides) {
    const file = `guides/${g.slug}/index.html`
    assert.ok(existsSync(join(root, "public", file)), file)
    const html = read(file)
    const canonical = `https://cal.lexcao.io${guidePath(g.slug)}`
    assert.ok(html.includes(`<link rel="canonical" href="${canonical}">`))
    assert.ok(html.includes(`<title>${g.title}</title>`))
    assert.ok(html.includes(`<meta name="description" content="${g.description}">`))
    titles.add(g.title)
    assert.ok(html.includes(`href="${g.cta.href}"`))
    assert.ok(["/#/log", "/#/library"].includes(g.cta.href))
    for (const other of guides) assert.ok(html.includes(`href="${guidePath(other.slug)}"`))
    assert.doesNotMatch(html, /历鑫|kcal|页面不计算热量/)
    assert.doesNotMatch(html, /bundle\.js/)
  }
  assert.equal(titles.size, guides.length)
})

test("sitemap 收录首页与全部指南页，robots 指向 sitemap", () => {
  const sitemap = read("sitemap.xml")
  assert.ok(sitemap.includes("<loc>https://cal.lexcao.io/</loc>"))
  for (const g of guides) assert.ok(sitemap.includes(`<loc>https://cal.lexcao.io${guidePath(g.slug)}</loc>`))
  assert.match(read("robots.txt"), /Sitemap: https:\/\/cal\.lexcao\.io\/sitemap\.xml/)
  // 静态指南是真实目录文件；若以后加 vercel.json，不能用 SPA rewrite 把 /guides 吞掉。
  if (existsSync(join(root, "vercel.json"))) {
    const vercel = JSON.parse(readFileSync(join(root, "vercel.json"), "utf8"))
    for (const rule of vercel.rewrites || []) assert.doesNotMatch(String(rule.source), /guides|\.\*|\(\./, `rewrite may swallow guides: ${rule.source}`)
  }
})
