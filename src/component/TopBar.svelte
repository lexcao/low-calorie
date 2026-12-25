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
  $: here = links.find((item) => item.path === current);
  let open = false;
</script>

<svelte:window on:keydown={(e) => { if (e.key === "Escape") open = false; }} />

<nav class="nav-bar" aria-label="主导航">
  <span class="nav-here">{here && here.path !== "/" ? here.label : ""}</span>
  <details class="nav-menu" bind:open>
    <summary class="nav-menu-btn" aria-label="菜单">
      <span class="nav-menu-lines" aria-hidden="true"><i></i><i></i></span>
      <span>菜单</span>
    </summary>
    <div class="nav-links">
      {#each links as item}
        <a
          class="nav-link"
          class:is-active={current === item.path}
          aria-current={current === item.path ? "page" : undefined}
          href={item.href}
          on:click={() => { open = false; }}
        >{item.label}</a>
      {/each}
    </div>
  </details>
</nav>
