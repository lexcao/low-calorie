<script>
  import { location } from "svelte-spa-router";

  export let title = "";
  export let sideHref = "";
  export let sideLabel = "";

  const links = [
    { href: "/#/", path: "/", label: "抽签" },
    { href: "/#/day", path: "/day", label: "抽一天" },
    { href: "/#/week", path: "/week", label: "抽一周" },
    { href: "/#/plan", path: "/plan", label: "今日搭配" },
    { href: "/#/log", path: "/log", label: "饮食打卡" },
    { href: "/#/weekly", path: "/weekly", label: "一周餐单" },
    { href: "/#/targets", path: "/targets", label: "热量目标" },
    { href: "/#/library", path: "/library", label: "菜品库" },
  ];

  $: current = $location || "/";
</script>

<nav class="nav-bar" aria-label="主导航">
  <div class="nav-links">
    {#each links as item}
      <a
        class="nav-link"
        class:is-active={current === item.path}
        aria-current={current === item.path ? "page" : undefined}
        href={item.href}
      >{item.label}</a>
    {/each}
  </div>
  {#if title}
    <span class="nav-meta">{title}</span>
  {:else if sideHref && sideLabel}
    <a class="nav-meta" href={sideHref}>{sideLabel}</a>
  {/if}
</nav>
