<script>
  import { location } from "svelte-spa-router";
  import Icon from "./Icon.svelte";

  export let title = "";
  export let sideHref = "";
  export let sideLabel = "";

  const links = [
    { href: "/#/", path: "/", label: "抽签", icon: "shuffle" },
    { href: "/#/day", path: "/day", label: "抽一天", icon: "sunrise" },
    { href: "/#/week", path: "/week", label: "抽一周", icon: "calendar-days" },
    { href: "/#/plan", path: "/plan", label: "今日搭配", icon: "utensils" },
    { href: "/#/log", path: "/log", label: "饮食打卡", icon: "clipboard" },
    { href: "/#/weekly", path: "/weekly", label: "一周餐单", icon: "calendar-range" },
    { href: "/#/targets", path: "/targets", label: "热量目标", icon: "target" },
    { href: "/#/library", path: "/library", label: "菜品库", icon: "book" },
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
      <span class="nav-menu-glyph" aria-hidden="true">
        {#if open}<Icon name="x" size={18} />{:else}<Icon name="menu" size={18} />{/if}
      </span>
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
        ><Icon name={item.icon} size={17} /><span>{item.label}</span></a>
      {/each}
    </div>
  </details>
</nav>
