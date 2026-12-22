"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BrandViewKey, CatalogueMetric, CatalogueSort, Dashboard, GripSize, HeadSizeFilter, PatternFilter, RacquetSpec, TargetEditor, WeightFilter } from "./baseline-types";
import { accents, alphabeticalBrandList, cataloguePageSize, featuredByBrand, gripOptions, matchesCatalogueFilters, maxCompareFrames, modelBrand, money, outboundHref, outboundRel, preorderTitle, relativeTime, sortCatalogueKeys, specNumber, uniqueRetailerOffers, validationPresentation } from "./baseline-catalogue";
import { CardSpecs, PatternBadge, PlayerFit, PlayRatings, RacquetImage, RacquetName } from "./racquet-visuals";
import { SaleRack } from "./SaleRack";
import { isOwnTarget } from "../lib/own-targets";
import { trendBarHeights, trendSummary } from "../lib/price-trend";
import { TermHelp } from "./TermTip";

// Cards fade in one after another. Only the first few of each page wait their
// turn, so a card far down the list is never held back for seconds.
const maxStaggeredCards = 6;

// Browse views that are not racquet lists.
const nonRacquetViews: BrandViewKey[] = ["special", "strings", "balls", "shoes", "accessories", "guide", "string-guide"];

// One brand's racquets, chosen in the filter bar (not the watchlist or all brands).
const isBrandView = (view: BrandViewKey) => view !== "all" && view !== "catalogue" && !nonRacquetViews.includes(view);

// Catalogue filter state lives in the parent (through this hook) so the
// choices survive switching to another tab and back.
export function useRacquetCatalogue(data: Dashboard | null, specs: Record<string, RacquetSpec>, metrics: Record<string, CatalogueMetric>, activeBrand: BrandViewKey) {
  const [headSizeFilter, setHeadSizeFilter] = useState<HeadSizeFilter>("all");
  const [weightFilter, setWeightFilter] = useState<WeightFilter>("all");
  const [patternFilter, setPatternFilter] = useState<PatternFilter>("all");
  const [sort, setSort] = useState<CatalogueSort>("featured");
  const [visibleCount, setVisibleCount] = useState(cataloguePageSize);

  const availableHeadSizes = useMemo(() => [...new Set(
    Object.values(specs)
      .map((spec) => specNumber(spec.head))
      .filter((size): size is number => Number.isFinite(size) && size >= 80 && size <= 140),
  )].sort((a, b) => a - b), [specs]);
  // Racquets whose card shows a price: in stock, or open for pre-order.
  const pricedKeys = useMemo(() => new Set((data?.offers ?? [])
    .filter((offer) => offer.currentPrice !== null && (offer.inStock || preorderTitle.test(offer.title)))
    .map((offer) => offer.modelKey)), [data?.offers]);
  const filterModelKeys = useCallback((keys: string[]) => {
    const sorted = sortCatalogueKeys(
      keys.filter((key) => matchesCatalogueFilters(key, headSizeFilter, weightFilter, patternFilter, specs)),
      sort,
      specs,
      data?.modelNames ?? {},
      metrics,
    );
    // Featured order keeps its sequence, with racquets no store has a price for moved to the end.
    return sort === "featured" ? [...sorted.filter((key) => pricedKeys.has(key)), ...sorted.filter((key) => !pricedKeys.has(key))] : sorted;
  }, [metrics, sort, data?.modelNames, headSizeFilter, patternFilter, pricedKeys, specs, weightFilter]);
  const brandModelKeys = useMemo(() => {
    if (activeBrand === "all") return data?.modelOrder ?? [];
    if (activeBrand === "catalogue") return (data?.modelOptions ?? []).map((option) => option.key);
    if (nonRacquetViews.includes(activeBrand)) return [];
    return (data?.modelOptions ?? []).filter((option) => modelBrand(option.key) === activeBrand).map((option) => option.key);
  }, [activeBrand, data]);
  // A brand's featured picks lead its list in featured order.
  const brandPickKeys = useMemo(() => {
    if (!isBrandView(activeBrand)) return [];
    const brand = activeBrand as keyof typeof featuredByBrand;
    return (data?.brandPicks?.[brand] ?? featuredByBrand[brand]).filter((key) => brandModelKeys.includes(key));
  }, [activeBrand, brandModelKeys, data]);
  const featuredModelKeys = useMemo(() => {
    if (activeBrand === "all") return brandModelKeys;
    return filterModelKeys([...new Set([...brandPickKeys, ...brandModelKeys])]);
  }, [activeBrand, brandModelKeys, brandPickKeys, filterModelKeys]);
  const visibleFeaturedModelKeys = useMemo(() =>
    activeBrand === "all" ? featuredModelKeys : featuredModelKeys.slice(0, visibleCount),
  [activeBrand, visibleCount, featuredModelKeys]);
  const saleOffers = useMemo(() => nonRacquetViews.includes(activeBrand)
    ? []
    : activeBrand === "all" || activeBrand === "catalogue"
    ? (data?.saleOffers ?? [])
    : (data?.saleOffers ?? []).filter((offer) => offer.title.toLowerCase().includes(activeBrand.toLowerCase())),
  [activeBrand, data]);

  return {
    headSizeFilter, setHeadSizeFilter, weightFilter, setWeightFilter, patternFilter, setPatternFilter, sort, setSort, setVisibleCount,
    availableHeadSizes, featuredModelKeys, visibleFeaturedModelKeys, brandPickKeys, saleOffers,
    resetPaging: () => setVisibleCount(cataloguePageSize),
    clearFilters: () => {
      setHeadSizeFilter("all");
      setWeightFilter("all");
      setPatternFilter("all");
      setSort("featured");
      setVisibleCount(cataloguePageSize);
    },
  };
}

export type RacquetCatalogueState = ReturnType<typeof useRacquetCatalogue>;

// What every racquet card needs from the screen around it.
export type RacquetCardContext = {
  data: Dashboard | null;
  specs: Record<string, RacquetSpec>;
  loading: boolean;
  activeBrand: BrandViewKey;
  compareKeys: string[];
  refreshingModels: Set<string>;
  targetEditor: TargetEditor;
  onToggleCompare: (modelKey: string) => void;
  onDealOpen: () => void;
  onShowRetailers: (modelKey: string) => void;
  onOpenRacquet: (modelKey: string) => void;
  onOpenAlert: (modelKey: string) => void;
};

export function RacquetBrowser({ catalogue, cards, modelFetch, onBrandChange, onGripSizeChange }: {
  catalogue: RacquetCatalogueState;
  cards: RacquetCardContext;
  modelFetch: { fetching: boolean; checking: boolean; message: string; onFetch: () => void };
  onBrandChange: (brand: BrandViewKey) => void;
  onGripSizeChange: (gripSize: GripSize) => void;
}) {
  const { data, loading, activeBrand } = cards;
  const { featuredModelKeys, visibleFeaturedModelKeys, brandPickKeys, saleOffers, setVisibleCount } = catalogue;
  // The full racquet list loads the next page as the visitor nears its end;
  // the "Show 24 more" button stays as a fallback.
  const moreButton = useRef<HTMLButtonElement>(null);
  const shownCount = visibleFeaturedModelKeys.length;
  const hasMore = activeBrand !== "all" && shownCount < featuredModelKeys.length;
  useEffect(() => {
    const button = moreButton.current;
    if (!hasMore || !button || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setVisibleCount((count) => Math.max(count, shownCount + cataloguePageSize));
    }, { rootMargin: "0px 0px 600px 0px" });
    observer.observe(button);
    return () => observer.disconnect();
  }, [hasMore, shownCount, setVisibleCount]);
  return <>
    {activeBrand !== "all" && <CatalogueControls catalogue={catalogue} data={data} activeBrand={activeBrand} onBrandChange={onBrandChange} modelFetch={modelFetch} onGripSizeChange={onGripSizeChange} />}

    <div className="model-grid">
      {visibleFeaturedModelKeys.map((modelKey, index) => <ModelCard modelKey={modelKey} index={index} featured={brandPickKeys.includes(modelKey)} cards={cards} key={`${modelKey}-${index}`} />)}
    </div>
    {hasMore && (
      <button ref={moreButton} className="catalogue-more" onClick={() => catalogue.setVisibleCount((count) => count + cataloguePageSize)}>
        Show {Math.min(cataloguePageSize, featuredModelKeys.length - shownCount)} more <span>{visibleFeaturedModelKeys.length} of {featuredModelKeys.length} shown</span>
      </button>
    )}
    {!loading && featuredModelKeys.length === 0 && <p className="catalogue-empty">{activeBrand !== "all" ? "No market racquets match those specs. Try clearing a filter." : "No racquets are available in this section right now."}</p>}

    {activeBrand !== "catalogue" && !nonRacquetViews.includes(activeBrand) && <SaleRack
      key={`${activeBrand}-${data?.gripSize}`}
      offers={saleOffers}
      loading={loading}
      gripSize={data?.gripSize ?? "L3"}
      eyebrow={activeBrand === "all" ? "THE REST OF THE SALE RACK" : `${activeBrand.toUpperCase()} DEALS`}
      title={activeBrand === "all" ? "Other racquets on sale." : `More ${activeBrand} racquets on sale.`}
    />}
  </>;
}

function CatalogueControls({ catalogue, data, activeBrand, modelFetch, onBrandChange, onGripSizeChange }: {
  catalogue: RacquetCatalogueState;
  data: Dashboard | null;
  activeBrand: BrandViewKey;
  onBrandChange: (brand: BrandViewKey) => void;
  modelFetch: { fetching: boolean; checking: boolean; message: string; onFetch: () => void };
  onGripSizeChange: (gripSize: GripSize) => void;
}) {
  const resultCount = catalogue.featuredModelKeys.length;
  const { headSizeFilter, weightFilter, patternFilter, sort, resetPaging } = catalogue;
  return (
    <div className="catalogue-controls" aria-label="Filter and sort racquets">
      <div className="catalogue-control-copy">
        <span className="settings-label">FIND YOUR SPEC</span>
        <strong>{resultCount} {resultCount === 1 ? "racquet" : "racquets"}</strong>
      </div>
      <label><span>Brand</span><select id="catalogue-brand" value={activeBrand} onChange={(event) => { onBrandChange(event.target.value as BrandViewKey); resetPaging(); }}>
        <option value="catalogue">All brands</option>{alphabeticalBrandList.map((brand) => <option value={brand} key={brand}>{brand}</option>)}
      </select></label>
      <label><span>Head size</span><select value={headSizeFilter} onChange={(event) => { catalogue.setHeadSizeFilter(event.target.value as HeadSizeFilter); resetPaging(); }}>
        <option value="all">Any head size</option>{catalogue.availableHeadSizes.map((size) => <option value={String(size)} key={`head-${size}`}>{size} in²</option>)}
      </select></label>
      <label htmlFor="catalogue-grip"><span>Grip size <TermHelp term="grip" label="How to find your grip size" /></span><select id="catalogue-grip" value={data?.gripSize ?? "L3"} onChange={(event) => onGripSizeChange(event.target.value as GripSize)}>
        {gripOptions.map((option) => <option value={option.key} key={`filter-${option.key}`}>{option.key} — {option.inches}</option>)}
      </select></label>
      <label><span>Unstrung weight</span><select value={weightFilter} onChange={(event) => { catalogue.setWeightFilter(event.target.value as WeightFilter); resetPaging(); }}>
        <option value="all">Any weight</option><option value="light">Up to 295 g</option><option value="medium">296–300 g</option><option value="standard">301–305 g</option><option value="heavy">306 g and up</option>
      </select></label>
      <label><span>String pattern</span><select value={patternFilter} onChange={(event) => { catalogue.setPatternFilter(event.target.value as PatternFilter); resetPaging(); }}>
        <option value="all">Any pattern</option><option value="16x19">16 × 19 · open</option><option value="16x20">16 × 20 · tighter</option><option value="18x20">18 × 20 · dense</option><option value="other">Other patterns</option>
      </select></label>
      <label><span>Sort by</span><select value={sort} onChange={(event) => { catalogue.setSort(event.target.value as CatalogueSort); resetPaging(); }}>
        <optgroup label="Recommended"><option value="featured">Featured order</option><option value="availability">Most widely stocked</option><option value="tour-presence">Tour presence: most represented</option><option value="discount">Biggest current discount</option></optgroup>
        <optgroup label="Style cues"><option value="style-distinctive">Style: bold & distinctive</option><option value="style-understated">Style: clean & understated</option></optgroup>
        <optgroup label="Name & price"><option value="name-asc">Name: A to Z</option><option value="name-desc">Name: Z to A</option><option value="price-asc">Price: low to high</option><option value="price-desc">Price: high to low</option></optgroup>
        <optgroup label="Specifications"><option value="stiffness-asc">Stiffness: softest to firmest</option><option value="stiffness-desc">Stiffness: firmest to softest</option><option value="head-asc">Head size: small to large</option><option value="head-desc">Head size: large to small</option><option value="weight-asc">Weight: light to heavy</option><option value="weight-desc">Weight: heavy to light</option></optgroup>
      </select></label>
      {!data?.publicPreview && <button className="model-fetch-button" onClick={modelFetch.onFetch} disabled={modelFetch.fetching || modelFetch.checking}>
        <span className={modelFetch.fetching ? "spin" : ""} aria-hidden="true">+</span>
        {modelFetch.fetching ? "Fetching models..." : "Fetch new models"}
      </button>}
      {(activeBrand !== "catalogue" || headSizeFilter !== "all" || weightFilter !== "all" || patternFilter !== "all" || sort !== "featured") && <button className="clear-catalogue" onClick={() => { onBrandChange("catalogue"); catalogue.clearFilters(); }}>Clear</button>}
      {modelFetch.message && <p className="model-fetch-status" aria-live="polite">{modelFetch.message}</p>}
      {sort === "availability" && <p className="catalogue-sort-note">Ranks distinct Canadian retailers with an in-stock listing. Comparable unit-sales totals are not publicly reported.</p>}
      {sort === "tour-presence" && <p className="catalogue-sort-note">Ranks manufacturer-reported professional representation for each endorsed racquet line.</p>}
      {(sort === "style-distinctive" || sort === "style-understated") && <p className="catalogue-sort-note">Style cues use the verified colour, model name and edition language where available. They are not a claim that one racquet looks better than another.</p>}
    </div>
  );
}

function ModelCard({ modelKey, index, featured, cards }: { modelKey: string; index: number; featured: boolean; cards: RacquetCardContext }) {
  const { data, specs, loading, activeBrand, compareKeys, targetEditor } = cards;
  const spec = specs[modelKey];
  const offers = (data?.offers ?? []).filter((offer) => offer.modelKey === modelKey);
  const inStock = offers.filter((offer) => offer.inStock && offer.currentPrice !== null)
    .sort((a, b) => (a.currentPrice ?? Infinity) - (b.currentPrice ?? Infinity));
  const release = data?.modelOptions.find((option) => option.key === modelKey);
  const preorderOffers = offers.filter((offer) => offer.currentPrice !== null && preorderTitle.test(offer.title));
  // A "pre-order" or "coming soon" label stops applying once a store has the racquet in stock.
  const preorder = release?.releaseStatus === "preorder" && !data?.gripsElsewhere?.[modelKey]?.length && !inStock.some((offer) => !preorderTitle.test(offer.title));
  const releaseLabel = release?.releaseStatus === "preorder" && !preorder ? null : release?.releaseLabel;
  const available = uniqueRetailerOffers([...inStock, ...preorderOffers]);
  const best = available[0];
  const target = data?.targets[modelKey] ?? 0;
  const belowTarget = Boolean(best && best.currentPrice !== null && best.currentPrice <= target);
  // The last eight recorded daily lows, oldest first.
  const history = (data?.history ?? []).filter((row) => row.modelKey === modelKey).slice(0, 8).reverse();
  const trendPrices = history.map((row) => row.price);
  const trendHeights = trendBarHeights(trendPrices);
  const trendText = trendSummary(trendPrices, money.format, data?.pricedGripSize ?? "L3");
  // In the public beta a target is Baseline's suggestion until the visitor changes it.
  const targetLabel = !data?.publicPreview ? "Target price" : isOwnTarget(data.targets, data.publishedTargets, modelKey) ? "Your target" : "Suggested target";
  // "Watching" is for the visitor's watchlist only; other racquets show no filler label.
  const statusLabel = belowTarget ? "Target hit" : releaseLabel ?? (data?.modelOrder.includes(modelKey) ? "Watching" : null);
  const selected = compareKeys.includes(modelKey);
  const compareFull = compareKeys.length >= maxCompareFrames && !selected;
  const validation = validationPresentation(data?.specValidation?.[modelKey]);
  return (
    <article className={`model-card ${accents[modelKey] ?? "blue"}`} style={{ "--delay": `${Math.min(index % cataloguePageSize, maxStaggeredCards) * 70}ms` } as React.CSSProperties}>
      <div className="card-top">
        <span className="model-number">{featured ? "FEATURED" : String(index + 1).padStart(2, "0")}</span>
        <div className="card-controls">
          <button className={`compare-toggle ${selected ? "selected" : ""}`} disabled={compareFull} onClick={() => cards.onToggleCompare(modelKey)}>{selected ? "✓ Compare" : "+ Compare"}</button>
          {statusLabel && <span className={`deal-pill ${belowTarget ? "hit" : preorder ? "preorder" : release?.releaseStatus === "new" ? "new-release" : ""}`}>{statusLabel}</span>}
        </div>
      </div>
      <div className="model-identity">
        <div><span className="brand-kicker">{modelBrand(modelKey)}</span><h3><RacquetName modelKey={modelKey} name={data?.modelNames[modelKey] ?? modelKey} onOpen={cards.onOpenRacquet} /></h3>{spec && <CardSpecs spec={spec} />}<PatternBadge pattern={spec?.pattern} /><PlayerFit spec={spec} /><PlayRatings spec={spec} />{cards.refreshingModels.has(modelKey) && <span className="model-refresh-state" role="status"><i />Refreshing specs &amp; photo…</span>}{activeBrand === "catalogue" && <span className="card-spec-source">{validation.tone !== "consensus" && <span>Specs: {spec?.source ?? "Catalogue fallback"}</span>}<i className={`spec-validation ${validation.tone}`}>{validation.label}</i></span>}</div>
        <RacquetImage modelKey={modelKey} spec={spec} className="model-thumbnail" width={122} height={158} alt={`${data?.modelNames[modelKey] ?? modelKey} racquet`} sizes="122px" onPreview={cards.onOpenRacquet} action="details" />
      </div>
      <div className="price-row">
        <div><span className="price-label">{best?.sourceState === "stale" ? "LAST VERIFIED PRICE" : preorder ? "BEST PRE-ORDER PRICE" : "BEST IN-STOCK PRICE"}</span><strong className="price">{best?.currentPrice != null ? money.format(best.currentPrice) : "—"}</strong></div>
        <div className="sparkbars" role="img" aria-label={trendText} title={trendText}>
          {history.length ? history.map((row, i) => <i key={`${row.checkedAt}-${i}`} style={{ height: `${trendHeights[i]}%` }} />) : <span>No history yet</span>}
        </div>
      </div>
      <div className="target-row">
        <span>{targetLabel} <TermHelp term={data?.publicPreview === false ? "target-admin" : "target-public"} label="What is a target price?" /></span>
        {targetEditor.editingKey === modelKey ? (
          <form onSubmit={(event) => { event.preventDefault(); targetEditor.save(modelKey); }}>
            <label><span>$</span><input autoFocus inputMode="decimal" value={targetEditor.draft} onChange={(event) => targetEditor.setDraft(event.target.value)} aria-label="Target price in Canadian dollars" /></label>
            <button type="submit">Save</button>
          </form>
        ) : <span className="target-actions"><button className="target-button" onClick={() => targetEditor.start(modelKey, target)}>{money.format(target)} <span>edit</span></button><button className="target-alert" onClick={() => cards.onOpenAlert(modelKey)} aria-label={`Set a price alert for ${data?.modelNames[modelKey] ?? modelKey}`} title="Price alert">🔔</button></span>}
      </div>
      <div className="offers">
        {loading ? <div className="loading-line" /> : available.length ? available.slice(0, 3).map((offer, offerIndex) => {
          const dropped = offer.previousPrice !== null && offer.currentPrice !== null && offer.currentPrice < offer.previousPrice;
          return <a href={outboundHref(offer.id)} target="_blank" rel={outboundRel} className="offer" key={offer.id} onClick={cards.onDealOpen}>
            <span className="rank">{offerIndex + 1}</span><span className="store"><strong>{offer.store}</strong><small>{offer.sourceState === "stale" ? `Last verified ${relativeTime(offer.lastChecked)}` : offer.gripSizes.length ? `${offer.gripSizes.length} grip ${offer.gripSizes.length === 1 ? "size" : "sizes"}` : "Check grip sizes"}</small></span>
            <span className="offer-price"><strong>{money.format(offer.currentPrice ?? 0)}</strong>{dropped && <small>↓ {money.format((offer.previousPrice ?? 0) - (offer.currentPrice ?? 0))}</small>}</span><span className="arrow" aria-hidden="true">↗</span>
          </a>;
        }) : <p className="empty">{preorder ? "No Canadian pre-order match found yet. Baseline will keep checking." : data?.gripsElsewhere?.[modelKey]?.length ? `Not in stock in ${data.gripSize} right now. Available in ${data.gripsElsewhere[modelKey].join(", ")}.` : "No in-stock match found today."}</p>}
      </div>
      {available.length > 0 && <button className="all-retailers-button" onClick={() => cards.onShowRetailers(modelKey)}>
        <span>Compare every store</span><strong>{available.length} {available.length === 1 ? "store" : "stores"}</strong><i aria-hidden="true">→</i>
      </button>}
    </article>
  );
}
