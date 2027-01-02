// Static SEO guide pages for 三餐签. Rendered by scripts/generate-site.mjs
// into public/guides/<slug>/index.html. Nutrition numbers come from the
// built-in food library (src/helper/planner.mjs), so they stay in sync.

import { FOOD_LIBRARY } from "../src/helper/planner.mjs"
import { computeRecipe } from "../src/helper/recipe.mjs"

const food = (name) => {
  const item = FOOD_LIBRARY.find((f) => f.name === name)
  if (!item) throw new Error(`guide references unknown food: ${name}`)
  return item
}

const n1 = (v) => (Math.round(v * 10) / 10).toString()

export const guides = [
  {
    slug: "weekly-calorie-budget",
    nav: "本周热量池",
    title: "减脂大餐怎么补救：本周热量池与聚餐预存怎么算 · 三餐签",
    heading: "减脂遇到大餐，怎么用本周热量池来补救",
    description: "减脂期聚餐吃多了不必一天饿回来。讲清楚三餐签「本周热量预算」怎么按周一到周日汇总、聚餐预存 +300/+500/+800 如何分摊到其余几天，以及安全下限托底。",
    cta: { href: "/#/log", label: "打开饮食打卡，看本周热量预算" },
    lead: "减脂不是每一天都必须一模一样。一周里总有聚餐、火锅或者一顿大餐。与其第二天拼命节食，不如把一周当成一个热量池：哪天多吃一点，就让这一周剩下的几天平摊掉。",
    sections: [
      {
        h: "本周热量池是怎么算的",
        body: [
          "三餐签的「饮食打卡」页有一块「本周热量预算」，按周一到周日划分一周。",
          "本周总预算 = 这一周每天的热量目标相加。没有设置热量目标时，暂按默认的 1500 计算，并提示你去设置。",
          "已经过去、但没有打卡的日子，会按当天的基准目标计入。这样不会把「没记录」误当成「没吃」，把额度虚增到后面几天。",
          "今天和之后的日子里，没有预留大餐的那些天，会平分剩下的额度，得到「日均建议」。",
        ],
      },
      {
        h: "聚餐预存：提前给大餐留出额度",
        body: [
          "知道某天要聚餐，可以点「聚餐预存」，选好日期，给那一天预留 +300、+500 或 +800。只能给今天或之后的日子预留。",
          "预留的那一天，建议额度 = 当天基准目标 + 预留量；这部分额度从本周剩下的池子里先扣出来，其余普通日的建议就会相应降低。",
        ],
        example: {
          title: "举个例子（周一，本周还没有记录）",
          lines: [
            "每天目标 1500，本周总预算 1500 × 7 = 10500。",
            "周六要聚餐，预留 +500，周六的建议约为 1500 + 500 = 2000。",
            "剩下 10500 − 2000 = 8500，平分给其余 6 天，每天约 1417。",
            "这样周六可以放心吃，其他几天只是每天少一点，不用靠挨饿补回来。",
          ],
        },
      },
      {
        h: "不会让你过度节食",
        body: [
          "如果平摊之后某天的建议低于安全下限（未填写身体资料时为 1200，填写后不低于你的基础代谢），三餐签会按安全下限托底，并提示「不必过度节食，下周慢慢拉平即可」。",
          "大餐之后，先看本周还剩多少额度，再决定后面几天怎么吃，比盯着某一天的数字更稳。",
        ],
      },
      {
        h: "怎么使用",
        list: [
          "在「目标」页设置每天的热量目标。",
          "每天在「饮食打卡」记录吃了什么。",
          "在「本周热量预算」里查看本周总预算、已摄入和剩余，以及余下几天的日均建议。",
          "有聚餐时提前「聚餐预存」，当天的建议会同步显示在打卡页。",
        ],
      },
    ],
  },
  {
    slug: "high-protein-gap",
    nav: "高蛋白补救",
    title: "减脂期蛋白质吃不够怎么补：今日蛋白质缺口救场 · 三餐签",
    heading: "减脂期蛋白质吃不够，怎么在剩余热量里补上",
    description: "减脂期蛋白质不够，又不想超出今天的热量？用三餐签食物库里的真实高蛋白食物对比热量与蛋白质，并了解「补蛋白救场」如何按剩余热量和忌口推荐 1 份、半份或两样组合。",
    cta: { href: "/#/log", label: "打开饮食打卡，看补蛋白救场" },
    lead: "减脂时蛋白质吃够，有助于保持饱腹感。难的是：到了晚上发现蛋白质还差一截，今天的热量却所剩不多。这时候要找的是「蛋白质多、热量相对少」的食物。",
    sections: [
      {
        h: "食物库里的高蛋白选择",
        body: ["下面是三餐签内置食物库里的常见食物，按每 1 热量能换到的蛋白质从高到低排列，数值为食物库中的参考值。"],
        table: {
          head: ["食物", "份量", "热量", "蛋白质 (g)"],
          rows: ["虾", "金枪鱼", "清蒸鲈鱼", "鸡胸肉", "去皮卤鸡腿", "无糖希腊酸奶", "无糖豆浆", "鸡蛋"].map(food).sort((a, b) => b.protein / b.calories - a.protein / a.calories).map((f) => {
            return [f.name, f.portion, String(f.calories), n1(f.protein)]
          }),
        },
        after: ["比如虾仁 100g 约 99 热量、蛋白质 20.9g；水浸金枪鱼 100g 约 116 热量、蛋白质 25.5g。相比之下，同样一份加餐，坚果的热量大多来自脂肪。具体吃多少，还要看你今天剩下多少热量。"],
      },
      {
        h: "「补蛋白救场」会怎么推荐",
        body: [
          "在「饮食打卡」页选中今天，如果蛋白质还没达到目标，会出现「补蛋白救场」，标题上直接写着还差多少克蛋白质、今天还剩多少热量。",
          "它会从内置食物库和你的「我的菜品库」里找候选，按 1 份或 0.5 份计算，也可以两样组合，但组合的总热量不会超过今天剩余的热量。",
          "排序时，能补齐缺口的方案排在前面；同样能补齐时，优先样数更少、热量更低的方案。最多给出 5 个建议，可以直接「记入晚餐」或「记入加餐」。",
          "设置了忌口的话，含忌口食材的食物和菜品会被排除。",
        ],
      },
      {
        h: "热量已经用完时",
        body: [
          "如果今天的热量已经用完，补蛋白救场会提示「今日热量已用完，不再推荐加餐」，不会劝你再吃。",
          "如果剩余热量不够补齐缺口，它会如实告诉你当前剩余热量下最多大约能补多少克蛋白质。",
          "如果今天的热量建议来自本周热量预算（比如为聚餐做过调整），剩余热量会按这个动态建议来算。",
        ],
      },
    ],
  },
  {
    slug: "weight-7day-average",
    nav: "体重 7 日均线",
    title: "减肥体重每天波动怎么看：7 日均线与周均对比 · 三餐签",
    heading: "减肥时体重每天上上下下，怎么看 7 日均线",
    description: "早上称重轻了，晚上又重了？单日体重容易受水分和饮食影响。讲清楚三餐签的体重 7 日均线怎么计算、缺记的日子怎么处理，以及「近 7 天平均 vs 前 7 天平均」怎么看趋势。",
    cta: { href: "/#/log", label: "打开饮食打卡，记录体重" },
    lead: "减脂期间，体重秤上的数字每天都会变。前一天吃得咸、喝水多少、排便与否，都可能让体重上下浮动。只盯着某一天的数字，很容易误以为自己到了平台期，或者白减了。",
    sections: [
      {
        h: "7 日均线怎么算",
        body: [
          "三餐签在「饮食打卡」页的体重趋势图上，除了每天的体重，还会画一条「7 日均线」。",
          "某一天的均线值 = 这一天及之前 6 天内，所有有效体重记录的平均值，保留 1 位小数。",
          "没记录的日子不会被补值，只按实际记录的次数平均。",
          "如果这一天本身没有记录，或者这 7 天窗口里有效记录少于 2 条，就不画均线，避免用一两个点假装成趋势。",
        ],
      },
      {
        h: "近 7 天平均 vs 前 7 天平均",
        body: [
          "体重图下方会显示一行周均对比：「近 7 天平均」「前 7 天平均」，以及两者的差值。",
          "近 7 天指今天及之前 6 天，前 7 天指再往前的 7 天。差值 = 近 7 天平均 − 前 7 天平均，负数表示下降。",
          "差值的绝对值小于 0.2 kg 时显示「基本持平」，否则显示「下降 X kg」或「上升 X kg」。",
          "任意一段记录少于 2 次时，会提示「每段至少记录 2 次后显示周均对比」，不会给出不可靠的结论。",
        ],
        example: {
          title: "举个例子",
          lines: [
            "前 7 天记录了 5 次，平均 65.4 kg；近 7 天记录了 6 次，平均 64.9 kg。",
            "差值 64.9 − 65.4 = −0.5 kg，显示「下降 0.5 kg」。",
            "即使其中某一天因为吃咸了涨了 0.6 kg，周均对比看的是两段时间的平均，不会被这一天带偏。",
          ],
        },
      },
      {
        h: "记录体重的小建议",
        list: [
          "尽量在相近的时间、相近的状态下称重，比如早上起床后。",
          "不必每天都称，但一周至少记录几次，均线和周均对比才有意义。",
          "看趋势时优先看 7 日均线的走向，而不是单日的涨跌。",
        ],
      },
    ],
  },
  {
    slug: "recipe-calories",
    nav: "菜谱算每份热量",
    title: "一锅家常菜怎么算每份热量与三大营养素 · 三餐签",
    heading: "一锅家常菜，怎么算每份热量和三大营养素",
    description: "自己做的一锅菜，怎么知道一份有多少热量、蛋白质、碳水和脂肪？讲清楚三餐签「按食材算一份」如何按份或按克计入食材、加上烹饪用油、再除以份数，并把每份结果存进我的菜品库。",
    cta: { href: "/#/library", label: "打开我的菜品库，按食材算一份" },
    lead: "外卖和包装食品往往标了营养，自己做的一锅菜却很难估。把用到的食材逐样列出来，加上炒菜用的油，再按一共几份平分，就能得到每份的热量和三大营养素。",
    sections: [],
  },
]

// Recipe example is computed with the same function the app uses.
const recipeItems = [
  { name: "鸡胸肉", amount: 300, unit: "克" },
  { name: "彩椒", amount: 1, unit: "份" },
  { name: "香菇", amount: 100, unit: "克" },
]
const recipeOil = { mode: "grams", grams: 10 }
const recipeServings = 2
const recipe = computeRecipe({
  items: recipeItems.map((i) => ({ food: food(i.name), amount: i.amount, unit: i.unit })),
  oil: recipeOil,
  servings: recipeServings,
})
if (!recipe.ok) throw new Error(`recipe guide example failed: ${recipe.error}`)

guides[3].sections = [
  {
    h: "「按食材算一份」怎么用",
    list: [
      "在「我的菜品库」点「按食材算一份」。",
      "逐行选择食材和用量。单位可以选「份」或「克」；按克计算时，会按食物库里这份食物标注的克数换算。",
      "如果某种食物的份量里没有可换算的克数，就不能按克填写，改按份填写即可。汤品按毫升标注时，按 1 ml ≈ 1 g 换算。",
      "食物库里没有的食材，可以作为「其他食材」手动填写营养。",
      "加上烹饪用油：可以按常见烹饪方式估算（煮、烤、煎、炒），也可以直接填用油克数。",
      "填写这一锅一共几份。份数至少为 1，按 0.5 份递增，最多 100 份。",
    ],
  },
  {
    h: "算一个例子：两人份的香菇彩椒鸡胸",
    body: ["以下数值由三餐签的计算逻辑按食物库参考值算出，实际会因食材和做法略有不同。"],
    table: {
      head: ["食材", "用量", "热量", "蛋白质 (g)", "碳水 (g)", "脂肪 (g)"],
      rows: recipe.lines.map((line) => [
        line.name,
        line.oil ? "" : `${line.amount} ${line.unit}`,
        n1(line.calories),
        n1(line.protein),
        n1(line.carbs),
        n1(line.fat),
      ]),
    },
    after: [
      `整锅合计：热量 ${n1(recipe.total.calories)}，蛋白质 ${n1(recipe.total.protein)}g，碳水 ${n1(recipe.total.carbs)}g，脂肪 ${n1(recipe.total.fat)}g。`,
      `一共 ${recipe.servings} 份，每份：热量 ${n1(recipe.perServing.calories)}，蛋白质 ${n1(recipe.perServing.protein)}g，碳水 ${n1(recipe.perServing.carbs)}g，脂肪 ${n1(recipe.perServing.fat)}g。`,
    ],
  },
  {
    h: "存进我的菜品库，之后直接打卡",
    body: [
      "算好之后，给这道菜起个名字、选好分类，就能把每份的热量和营养存进「我的菜品库」。",
      "之后在「饮食打卡」里可以直接选这道菜记录；蛋白质不够时，「补蛋白救场」也会把菜品库里的菜纳入推荐。",
      "这些数值是按食物库参考值做的估算，方便日常记录，不作为营养或医疗建议。",
    ],
  },
]

export const guidePath = (slug) => `/guides/${slug}/`

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;",
}[char]))

const tableHtml = (table) => `<div class="guide-table-wrap"><table class="guide-table">
<thead><tr>${table.head.map((h, i) => `<th${i > 1 ? ' class="num"' : ""}>${escapeHtml(h)}</th>`).join("")}</tr></thead>
<tbody>
${table.rows.map((row) => `<tr>${row.map((cell, i) => `<td${i > 1 ? ' class="num"' : ""}>${escapeHtml(cell)}</td>`).join("")}</tr>`).join("\n")}
</tbody>
</table></div>`

const sectionHtml = (s) => [
  `<section class="guide-section">`,
  `<h2>${escapeHtml(s.h)}</h2>`,
  ...(s.body || []).map((p) => `<p>${escapeHtml(p)}</p>`),
  s.list ? `<ol>\n${s.list.map((li) => `<li>${escapeHtml(li)}</li>`).join("\n")}\n</ol>` : "",
  s.table ? tableHtml(s.table) : "",
  ...(s.after || []).map((p) => `<p>${escapeHtml(p)}</p>`),
  s.example ? `<div class="guide-example"><p class="guide-example-title">${escapeHtml(s.example.title)}</p>\n${s.example.lines.map((l) => `<p>${escapeHtml(l)}</p>`).join("\n")}\n</div>` : "",
  `</section>`,
].filter(Boolean).join("\n")

export function renderGuide(guide, { branding, guides: all }) {
  const canonical = new URL(guidePath(guide.slug), branding.url).href
  const ogImage = new URL(`${branding.icons.ogImage}?v=${branding.iconVersion}`, branding.url).href
  const others = all.filter((g) => g.slug !== guide.slug)
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: guide.heading,
    description: guide.description,
    inLanguage: branding.locale,
    url: canonical,
    image: ogImage,
    isPartOf: { "@type": "WebApplication", name: branding.fullName, url: branding.url },
  }
  const icon = (p) => `${p}?v=${branding.iconVersion}`
  return `<!DOCTYPE html>
<!-- Generated by scripts/generate-site.mjs from scripts/guides.mjs. Do not edit by hand. -->
<html lang="${escapeHtml(branding.locale)}">
<head>
	<meta charset="utf-8">
	<meta name="viewport" content="width=device-width, initial-scale=1">
	<title>${escapeHtml(guide.title)}</title>
	<meta name="description" content="${escapeHtml(guide.description)}">
	<link rel="canonical" href="${escapeHtml(canonical)}">
	<meta name="robots" content="index, follow">
	<meta property="og:type" content="article">
	<meta property="og:locale" content="${escapeHtml(branding.ogLocale)}">
	<meta property="og:site_name" content="${escapeHtml(branding.fullName)}">
	<meta property="og:title" content="${escapeHtml(guide.title)}">
	<meta property="og:description" content="${escapeHtml(guide.description)}">
	<meta property="og:url" content="${escapeHtml(canonical)}">
	<meta property="og:image" content="${escapeHtml(ogImage)}">
	<meta name="twitter:card" content="summary_large_image">
	<meta name="twitter:title" content="${escapeHtml(guide.title)}">
	<meta name="twitter:description" content="${escapeHtml(guide.description)}">
	<meta name="twitter:image" content="${escapeHtml(ogImage)}">
	<link rel="icon" href="${icon(branding.icons.faviconIco)}" sizes="any">
	<link rel="icon" type="image/png" sizes="32x32" href="${icon(branding.icons.favicon32)}">
	<link rel="icon" type="image/png" sizes="16x16" href="${icon(branding.icons.favicon16)}">
	<link rel="apple-touch-icon" href="${icon(branding.icons.appleTouch)}">
	<link rel="stylesheet" href="/stage.css?v=1">
	<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, "\\u003c")}</script>
</head>
<body class="guide-page">
<header class="mast guide-mast">
  <a class="brand-name" href="/">三餐签</a>
  <nav class="guide-nav" aria-label="使用指南">${all.map((g) => `<a href="${guidePath(g.slug)}"${g.slug === guide.slug ? ' aria-current="page"' : ""}>${escapeHtml(g.nav)}</a>`).join("")}</nav>
</header>
<main class="guide">
  <p class="guide-kicker"><a href="/">三餐签</a> · 使用指南</p>
  <h1>${escapeHtml(guide.heading)}</h1>
  <p class="guide-lead">${escapeHtml(guide.lead)}</p>
  <p class="guide-cta"><a class="btn btn-ink" href="${guide.cta.href}">${escapeHtml(guide.cta.label)}</a></p>
${guide.sections.map(sectionHtml).join("\n")}
  <section class="guide-section guide-end">
    <p class="guide-cta"><a class="btn btn-ink" href="${guide.cta.href}">${escapeHtml(guide.cta.label)}</a></p>
    <p class="guide-note">三餐签的热量与营养数值来自内置食物库的参考值，仅供日常记录参考，不提供医疗建议。</p>
  </section>
  <nav class="guide-more" aria-label="其他指南">
    <p>其他指南</p>
    <ul>${others.map((g) => `<li><a href="${guidePath(g.slug)}">${escapeHtml(g.heading)}</a></li>`).join("")}<li><a href="/">回到三餐签首页</a></li></ul>
  </nav>
</main>
</body>
</html>
`
}
