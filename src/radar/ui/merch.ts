/** Merchandise: the artist's own picks first, then what individual releases sell, a few releases at a time. */
import { h, replace } from "../../core/dom.ts";
import { icon } from "../../icons/index.ts";
import { locale, t } from "../../i18n/index.ts";
import { Button, Select } from "../../components/ui.ts";
import { currenciesOf, sortMerch, type MerchSort } from "../logic.ts";
import { mergeMerch } from "../parse.ts";
import type { MerchCategory, RadarMerch } from "../types.ts";
import { art, badge, chips, empty, go, note, skeleton, type RadarView } from "./kit.ts";

export function price(m: RadarMerch): string {
  if (m.amount === null || !m.currency) return m.price;
  try { return new Intl.NumberFormat(locale(), { style: "currency", currency: m.currency }).format(m.amount); } catch { return m.price; }
}

/** A shop tile: the picture is the way to the store, the price sits under the name. */
export function productCard(v: RadarView, m: RadarMerch): HTMLElement {
  const picture = art(m.image, "store", "obr-product-art");
  const shop = m.url ? h("a", { class: "obr-product-shot", href: m.url, target: "_blank", rel: "noopener noreferrer", title: m.description || m.name, "aria-label": `${m.name} – ${t("radar.openStore")}` }, picture, h("span", { class: "obr-product-go" }, icon("openNew", { size: 16 }), t("radar.openStore")))
    : h("div", { class: "obr-product-shot", title: m.description }, picture);
  return h("article", { class: "obr-product", "data-id": m.id },
    shop,
    m.tags.length ? h("div", { class: "obr-tags" }, ...m.tags.map((x) => badge(t(`radar.tag.${x}`), "is-accent"))) : null,
    h("h3", { title: m.name }, m.name),
    h("strong", { class: "obr-price" }, price(m) || t("radar.noPrice")),
    m.albumName ? h("button", { type: "button", class: "ob-plink obr-product-album", title: m.albumName, onClick: () => go(v, m.albumUri) }, m.albumName) : null);
}

export function merchSection(v: RadarView): HTMLElement {
  const st = v.state.merch, scope = v.scope, radar = v.page.store.get().radar;
  const batch = radar.lazy ? 3 : 8;
  // newest first: that is where new products are. Compilations rarely have their own.
  const releases = v.data.releases.filter((r) => r.kind !== "compilation");
  let items = v.data.merch, checked = 0, busy = false, failures = 0;
  const box = h("div", { class: "obr-stack" });
  const paint = () => {
    const categories = [...new Set(items.map((m) => m.category))];
    if (st.category !== "all" && !categories.includes(st.category) && !busy) st.category = "all";
    const rows = sortMerch(items, st.sort, st.category), shown = rows.slice(0, st.shown);
    const grid = (l: RadarMerch[]) => h("div", { class: "obr-products" }, ...l.map((m) => productCard(v, m)));
    // as the store has it, everything is grouped into shelves by kind; a chosen sort or filter is one list
    const shelves = st.category === "all" && st.sort === "featured" && categories.length > 1
      ? categories.map((c) => ({ c, l: shown.filter((m) => m.category === c) })).filter((x) => x.l.length).map((x) => h("section", { class: "obr-shelf" }, h("h2", null, t(`radar.cat.${x.c}`), h("small", null, String(rows.filter((m) => m.category === x.c).length))), grid(x.l)))
      : [grid(shown)];
    replace(box,
      v.data.broken.includes("merch") ? note(t("radar.err.shape")) : null,
      items.length ? h("div", { class: "obr-tools obr-shopbar" },
        categories.length > 1 ? chips<MerchCategory | "all">(t("radar.filter"), st.category, [["all", t("all")], ...categories.map((c) => [c, t(`radar.cat.${c}`)] as [MerchCategory, string])], (c) => { st.category = c; st.shown = 24; paint(); }) : null,
        Select(st.sort, [["featured", t("radar.sort.featured")], ["priceAsc", t("radar.sort.priceAsc")], ["priceDesc", t("radar.sort.priceDesc")], ["name", t("radar.sort.name")]] as [MerchSort, string][], t("radar.sort"), (s) => { st.sort = s; paint(); })) : null,
      currenciesOf(items).length > 1 && st.sort.startsWith("price") ? note(t("radar.currencies")) : null,
      ...(rows.length ? shelves : [busy ? skeleton(3) : empty("store", t(items.length ? "radar.noMatch" : "radar.noMerch"))]),
      rows.length > st.shown ? Button(t("radar.loadMore"), () => { st.shown += 24; paint(); }) : null,
      releases.length ? h("div", { class: "obr-tools" },
        note(t("radar.merchChecked", { n: checked, total: releases.length }) + (failures ? ` ${t("radar.partial")}` : "")),
        checked < releases.length ? Button(t(busy ? "loading" : "radar.moreReleases"), () => { st.releases = checked + batch; void load(); }, { disabled: busy }) : null) : null,
      note(t("radar.merchNote")));
  };
  async function load(): Promise<void> {
    if (busy) return;
    busy = true; paint();
    const want = Math.min(releases.length, st.releases);
    while (checked < want) {
      const group = releases.slice(checked, Math.min(want, checked + 3));
      const got = await Promise.allSettled(group.map((r) => v.service.albumMerch(v.uri, v.data.name, { uri: r.uri, name: r.name })));
      if (scope.isDisposed) return;
      checked += group.length;
      for (const g of got) if (g.status === "fulfilled") items = mergeMerch(items, g.value); else failures++;
      paint();
      // a client that cannot answer at all is not asked for the rest
      if (got.every((g) => g.status === "rejected")) break;
    }
    busy = false; paint();
  }
  st.releases = Math.max(st.releases, batch);
  paint();
  void load();
  return box;
}
