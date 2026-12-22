"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BaselineCoach, type CoachString } from "./BaselineCoach";
import type { Dashboard, MarketTab, GripSize, BrandKey, BrandViewKey, AnalyticsSummary, OpportunityMode, InstallPromptEvent, TargetEditor } from "./baseline-types";
import {
  writePublicPreferences,
  applyPublicPreferences,
  publicPreferencesFromDashboard,
  brandList,
  modelBrand,
  maxCompareFrames,
  gripLabel,
  gripOptions,
  money,
  outboundHref,
  uniqueRetailerOffers,
} from "./baseline-catalogue";
import { AccessoryMarket, useAccessoryMarket } from "./AccessoryMarket";
import { affiliateDisclosurePath, hasAffiliateLinks } from "./affiliate-disclosure";
import { AffiliateNote } from "./AffiliateNote";
import { racquetHash, racquetKeyFromHash, racquetStepFor } from "./racquet-link";
import { AnalyticsPanel } from "./AnalyticsPanel";
import { BallMarket, useBallMarket } from "./BallMarket";
import { ShoeMarket, useShoeMarket } from "./ShoeMarket";
import { dashboardForGrip } from "../lib/grip-view";
import { racquetOffersOnScreen, stalePriceCount } from "../lib/source-health-text";
import { catalogueMetrics as computeCatalogueMetrics, coachModels as computeCoachModels, marketplaceHealth as computeMarketplaceHealth, opportunityChoices as computeOpportunityChoices, resolveRacquetSpecs } from "./dashboard-insights";
import { RacquetGuide, StringGuide } from "./EquipmentGuides";
import { RacquetSearch } from "./RacquetSearch";
import { RacquetBrowser, useRacquetCatalogue, type RacquetCardContext } from "./RacquetBrowser";
import { CompareTray, ComparisonDialog, ImagePreviewDialog, RetailerDialog, type RacquetDialogTab } from "./RacquetDialogs";
import { RetailHero, SourceHealth } from "./RetailHero";
import { SettingsPanel, type InstallContext } from "./SettingsPanel";
import { SpecialEditionMarket, useSpecialEditions } from "./SpecialEditionMarket";
import { StringMarket, useStringMarket } from "./StringMarket";
import { TermHelp } from "./TermTip";
import { UsedMarket, useUsedBoard } from "./UsedMarket";

const browseHeadings: Partial<Record<BrandViewKey, { eyebrow: string; title: string }>> = {
  all: { eyebrow: "YOUR WATCHLIST", title: "Six racquets, best Canadian prices." },
  catalogue: { eyebrow: "THE COMPLETE MARKET", title: "All racquets. One searchable market." },
  special: { eyebrow: "LIMITED COLOURWAYS & COLLABORATIONS", title: "Special editions in every available grip." },
  strings: { eyebrow: "CANADIAN TENNIS STRING MARKET", title: "Find the right feel, type, and gauge." },
  balls: { eyebrow: "CANADIAN TENNIS BALL MARKET", title: "The right ball for every court." },
  shoes: { eyebrow: "CANADIAN TENNIS SHOE MARKET", title: "Court shoes, in your size." },
  accessories: { eyebrow: "RACQUET ACCESSORIES ACROSS CANADA", title: "Everything around the frame, in one place." },
  guide: { eyebrow: "LEARN · RACQUETS", title: "What racquet numbers feel like on court." },
  "string-guide": { eyebrow: "LEARN · STRINGS", title: "What to put in the frame." },
};

// Less-used sections sit behind one menu, named for its largest section so
// visitors can tell shoes are covered; both guides sit under "Learn".
const moreSections: Array<{ key: BrandViewKey; label: string }> = [
  { key: "special", label: "Special editions" }, { key: "balls", label: "Balls" }, { key: "shoes", label: "Shoes" }, { key: "accessories", label: "Accessories" },
];
const startHereKey = "baseline-start-here";
// The coach button keeps its label near the top of the page (px scrolled), and
// for the first few seconds of a visit (ms); after that only the round button stays.
const coachCompactAfter = 320;
const coachLabelTime = 8000;
const visitKey = "baseline-visit-counted";

// Back and Forward inside this page only change the part of the address after "#".
// The framework (vinext) answers every such move by fetching the page again; on this
// static site that request fails and the whole page reloads, losing the visitor's
// filters and place. A move within the page needs no fetch, so it is skipped. If the
// framework's entry point is ever renamed this does nothing, and Back reloads as before.
type FrameworkNavigate = (href: string, redirectDepth?: number, kind?: string, ...rest: unknown[]) => Promise<unknown>;
// The address (without the part after "#") of the page while Baseline is on screen, else null.
let pageOnScreen: string | null = null;
let backStaysInPage = false;
function keepBackWithinPage() {
  if (backStaysInPage) return;
  const host = window as typeof window & { __VINEXT_RSC_NAVIGATE__?: FrameworkNavigate };
  const navigate = host.__VINEXT_RSC_NAVIGATE__;
  if (typeof navigate !== "function") return;
  backStaysInPage = true;
  host.__VINEXT_RSC_NAVIGATE__ = (href, redirectDepth, kind, ...rest) => {
    const target = new URL(href, window.location.href);
    return kind === "traverse" && target.pathname + target.search === pageOnScreen ? Promise.resolve() : navigate(href, redirectDepth, kind, ...rest);
  };
}

// The history step this page adds for an open racquet is marked, so it is recognised
// again after Back and Forward, or a reload, and reused instead of adding another.
const racquetStepMark = "baselineRacquetStep";
const onRacquetStep = () => Boolean((window.history.state as Record<string, unknown> | null)?.[racquetStepMark]);

// The referring site's name ("google.com"), or "direct" for none or this site.
function referringSite(referrer: string, ownHost: string) {
  try {
    const host = new URL(referrer).hostname.replace(/^www./, "");
    return host && host !== ownHost.replace(/^www./, "") ? host : "direct";
  } catch {
    return "direct";
  }
}

const browseLegends: Partial<Record<BrandViewKey, React.ReactNode>> = {
  special: <><span className="special-dot" /> Verified grip-level stock <span className="stock-dot" /> In stock</>,
  strings: <><span className="string-dot" /> Canadian prices <span className="stock-dot" /> In stock</>,
  balls: <><span className="string-dot" /> Package-matched prices <span className="stock-dot" /> In stock</>,
  shoes: <><span className="string-dot" /> Size-matched prices <span className="stock-dot" /> In stock</>,
  accessories: <><span className="accessory-dot" /> Canadian prices <span className="stock-dot" /> In stock</>,
  guide: <><span className="string-dot" /> Plain language <span className="stock-dot" /> Published specs vary by setup</>,
  "string-guide": <><span className="string-dot" /> Plain language <span className="stock-dot" /> Published specs vary by setup</>,
};

export function BaselineApp() {
  const [activeMarket, setActiveMarket] = useState<MarketTab>("retail");
  // What the server sent; everything on screen uses `data`, priced for the chosen grip.
  const [dashboard, setData] = useState<Dashboard | null>(null);
  const data = useMemo(() => dashboard && dashboardForGrip(dashboard) as Dashboard, [dashboard]);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [modelFetching, setModelFetching] = useState(false);
  const [refreshingModels, setRefreshingModels] = useState<Set<string>>(() => new Set());
  const modelRefreshTimes = useRef(new Map<string, number>());
  const [modelFetchMessage, setModelFetchMessage] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [notifications, setNotifications] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [targetDraft, setTargetDraft] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [analyticsOpen, setAnalyticsOpen] = useState(false);
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsDays, setAnalyticsDays] = useState(30);
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [installContext, setInstallContext] = useState<InstallContext>("browser");
  const [activeBrand, setActiveBrand] = useState<BrandViewKey>("all");
  const [compareKeys, setCompareKeys] = useState<string[]>([]);
  const [comparisonOpen, setComparisonOpen] = useState(false);
  const [retailerModelKey, setRetailerModelKey] = useState<string | null>(null);
  const [imagePreviewKey, setImagePreviewKey] = useState<string | null>(null);
  const [racquetTab, setRacquetTab] = useState<RacquetDialogTab>("specs");
  // The bell on a racquet card opens the pop-up with its price alert form showing.
  const [racquetAlertOpen, setRacquetAlertOpen] = useState(false);
  const [opportunityMode, setOpportunityMode] = useState<OpportunityMode>("target");
  const [coachOpen, setCoachOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [showStartHere, setShowStartHere] = useState(false);
  // After a moment, or past the top of the page, the coach button shrinks to its round ball so it stops covering prices.
  const [coachCompact, setCoachCompact] = useState(false);

  const resolvedRacquetSpecs = useMemo(() => resolveRacquetSpecs(data), [data]);
  const catalogueMetrics = useMemo(() => computeCatalogueMetrics(data), [data]);
  const opportunityChoices = useMemo(() => computeOpportunityChoices(data), [data]);
  const marketplaceHealth = useMemo(() => computeMarketplaceHealth(data), [data]);
  const retailerModelOffers = useMemo(() => retailerModelKey ? uniqueRetailerOffers((data?.offers ?? []).filter((offer) => offer.modelKey === retailerModelKey && offer.currentPrice !== null && (offer.inStock || /pre[- ]?order|coming soon/i.test(offer.title)))) : [], [data, retailerModelKey]);

  // Alerts follow the priced grip, whichever grip the visitor chose: its best price today
  // (a fresh price before a last-verified one, as the alert sender picks it).
  const retailerModelAlertPrice = useMemo(() => retailerModelKey ? uniqueRetailerOffers((dashboard?.offers ?? []).filter((offer) => offer.modelKey === retailerModelKey && offer.inStock && offer.currentPrice !== null))[0]?.currentPrice ?? null : null, [dashboard, retailerModelKey]);

  const catalogue = useRacquetCatalogue(data, resolvedRacquetSpecs, catalogueMetrics, activeBrand);
  const specialEditions = useSpecialEditions(data?.specialOffers ?? data?.offers, data?.gripSize ?? "L3");
  const stringMarket = useStringMarket(data?.stringOffers);
  const ballMarket = useBallMarket(data?.ballOffers);
  const shoeMarket = useShoeMarket(data?.shoeOffers);
  const accessoryMarket = useAccessoryMarket(data?.accessoryOffers);
  const usedBoard = useUsedBoard(data);

  const coachModels = useMemo(() => computeCoachModels(data, resolvedRacquetSpecs), [data, resolvedRacquetSpecs]);
  const coachStrings = useMemo<CoachString[]>(() => stringMarket.allGroups.map((group) => ({
    key: group.key,
    title: group.title,
    brand: group.brand,
    type: group.type,
    gauges: group.gauges,
    format: group.format,
    price: group.bestOffer.currentPrice ?? 0,
    store: group.bestOffer.store,
    url: outboundHref(group.bestOffer.id),
  })).filter((item) => item.price > 0), [stringMarket.allGroups]);

  const load = useCallback(async () => {
    const response = await fetch("/api/tracker", { cache: "no-store" });
    if (!response.ok) throw new Error("Could not load prices");
    setData(applyPublicPreferences(await response.json() as Dashboard));
  }, []);

  const trackAnalytics = useCallback((event: string, detail?: string) => {
    if (!data?.publicPreview || navigator.doNotTrack === "1") return;
    const query = new URLSearchParams({ event });
    if (detail) query.set("detail", detail);
    void fetch(`/api/analytics?${query.toString()}`, { cache: "no-store", keepalive: true }).catch(() => undefined);
  }, [data?.publicPreview]);

  const openAnalytics = useCallback(async (days = 30) => {
    setAnalyticsOpen(true);
    setAnalyticsDays(days);
    setAnalyticsLoading(true);
    try {
      const response = await fetch(`/api/analytics?days=${days}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Could not load analytics");
      setAnalytics(await response.json() as AnalyticsSummary);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load analytics");
    } finally {
      setAnalyticsLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (new URLSearchParams(window.location.search).get("market") === "used") setActiveMarket("used");
      load().catch((caught) => setError(caught.message)).finally(() => setLoading(false));
      setNotifications(localStorage.getItem("baseline-notifications") === "on" && Notification.permission === "granted");
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    // Local storage is browser-only: reading it after hydration keeps the
    // first render identical to the server's.
    let hidden = false;
    try { hidden = localStorage.getItem(startHereKey) === "hidden"; } catch { /* storage blocked: keep showing it */ }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setShowStartHere(!hidden);
  }, []);

  useEffect(() => {
    if (!data?.publicPreview) return;
    trackAnalytics("page_view");
    // A visit is counted once per browser tab session, with the referring
    // site's name only (or "direct").
    try {
      if (sessionStorage.getItem(visitKey)) return;
      sessionStorage.setItem(visitKey, "1");
    } catch { /* storage blocked: count the page view only */ return; }
    trackAnalytics("visit", referringSite(document.referrer, window.location.hostname));
  }, [data?.publicPreview, trackAnalytics]);

  // Buttons and tips mark themselves with data-analytics="<event>" (and an
  // optional data-analytics-detail); one listener counts them all.
  useEffect(() => {
    const countClick = (event: MouseEvent) => {
      const marked = (event.target as Element | null)?.closest?.("[data-analytics]");
      const name = marked?.getAttribute("data-analytics");
      if (name) trackAnalytics(name, marked?.getAttribute("data-analytics-detail") ?? undefined);
    };
    document.addEventListener("click", countClick);
    return () => document.removeEventListener("click", countClick);
  }, [trackAnalytics]);

  useEffect(() => {
    if (!data?.publicPreview || activeBrand === "all") return;
    trackAnalytics("browse_section", activeBrand);
  }, [activeBrand, data?.publicPreview, trackAnalytics]);

  useEffect(() => {
    if (data?.publicPreview && activeMarket === "used") trackAnalytics("used_market");
  }, [activeMarket, data?.publicPreview, trackAnalytics]);

  useEffect(() => {
    // Counts store comparisons only, as before; opening a racquet's specs is not one.
    if (data?.publicPreview && retailerModelKey && racquetTab === "retailers") trackAnalytics("retailer_open");
  }, [data?.publicPreview, retailerModelKey, racquetTab, trackAnalytics]);

  useEffect(() => {
    if (data?.publicPreview && comparisonOpen) trackAnalytics("comparison_open");
  }, [comparisonOpen, data?.publicPreview, trackAnalytics]);

  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    const capacitor = (window as typeof window & { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
    const standalone = window.matchMedia("(display-mode: standalone)").matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent);
    // Browser-only values: reading them after hydration keeps the first render
    // identical to the server's.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setInstallContext(capacitor?.isNativePlatform?.() ? "native" : standalone ? "installed" : ios ? "ios" : "browser");
    const capturePrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const markInstalled = () => {
      setInstallPrompt(null);
      setInstallContext("installed");
    };
    window.addEventListener("beforeinstallprompt", capturePrompt);
    window.addEventListener("appinstalled", markInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", capturePrompt);
      window.removeEventListener("appinstalled", markInstalled);
    };
  }, []);

  useEffect(() => {
    if (!retailerModelKey) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setRetailerModelKey(null); };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [retailerModelKey]);

  useEffect(() => {
    let labelTimedOut = false;
    const update = () => setCoachCompact(labelTimedOut || window.scrollY > coachCompactAfter);
    // A reloaded page can start part-way down.
    const frame = window.requestAnimationFrame(update);
    const timer = window.setTimeout(() => { labelTimedOut = true; update(); }, coachLabelTime);
    window.addEventListener("scroll", update, { passive: true });
    return () => { window.cancelAnimationFrame(frame); window.clearTimeout(timer); window.removeEventListener("scroll", update); };
  }, []);

  // Opening a racquet from the page adds one step to the browser's history, so
  // Back (or the phone's back swipe) closes the pop-up instead of leaving Baseline.
  // Closing with the X only clears the address: the step stays and the next racquet
  // reuses it, so the page never moves through history by itself.
  const linkedRacquet = useRef<string | null>(null);
  useEffect(() => {
    const page = window.location.pathname + window.location.search;
    if (retailerModelKey) {
      const step = racquetStepFor(window.location.hash, retailerModelKey, { racquetOpen: Boolean(linkedRacquet.current), onRacquetStep: onRacquetStep() });
      if (step === "replace") window.history.replaceState(window.history.state, "", racquetHash(retailerModelKey));
      if (step === "push") {
        keepBackWithinPage();
        // Back would scroll to an address such as "#top": drop it before adding the step.
        if (window.location.hash) window.history.replaceState(window.history.state, "", page);
        window.history.pushState({ [racquetStepMark]: true }, "", racquetHash(retailerModelKey));
      }
    } else if (linkedRacquet.current && racquetKeyFromHash(window.location.hash)) {
      window.history.replaceState(window.history.state, "", page);
    }
    linkedRacquet.current = retailerModelKey;
  }, [retailerModelKey]);

  // Each racquet has a shareable link (#racquet-<model key>) that opens its
  // specs. The address follows the open pop-up so it can be copied or shared.
  const modelNames = data?.modelNames;
  useEffect(() => {
    const openFromLink = () => {
      const modelKey = racquetKeyFromHash(window.location.hash);
      // Already open: fresh prices arriving must not switch its tab back to Specs.
      if (modelKey && modelKey === linkedRacquet.current) return;
      if (modelKey && modelNames?.[modelKey]) { setRacquetTab("specs"); setRacquetAlertOpen(false); setRetailerModelKey(modelKey); }
    };
    openFromLink();
    window.addEventListener("hashchange", openFromLink);
    return () => window.removeEventListener("hashchange", openFromLink);
  }, [modelNames]);

  const knownModels = useRef(modelNames);
  useEffect(() => { knownModels.current = modelNames; }, [modelNames]);
  useEffect(() => {
    pageOnScreen = window.location.pathname + window.location.search;
    keepBackWithinPage();
    const onBackOrForward = () => {
      // Forward onto a racquet's step: the hashchange listener above opens it.
      const modelKey = racquetKeyFromHash(window.location.hash);
      if (modelKey && knownModels.current?.[modelKey]) return;
      // A racquet the page cannot open from its address alone (a special edition with no
      // catalogue entry): clear the address, so it never names a racquet that is not shown.
      if (modelKey && pageOnScreen) window.history.replaceState(window.history.state, "", pageOnScreen);
      // Back from an open racquet: the address no longer names one, so close it.
      if (!linkedRacquet.current) return;
      setImagePreviewKey(null);
      setRetailerModelKey(null);
    };
    window.addEventListener("popstate", onBackOrForward);
    return () => { pageOnScreen = null; window.removeEventListener("popstate", onBackOrForward); };
  }, []);

  const installBaseline = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "accepted") setInstallContext("installed");
    setInstallPrompt(null);
  };

  // The NAS answers an admin change with the whole dashboard. Cloudflare saves
  // the change, answers { ok, message } and republishes in the background, so
  // the page applies the change itself straight away.
  const adoptAnswer = useCallback(async (response: Response, local?: (current: Dashboard) => Dashboard) => {
    const body = await response.json().catch(() => ({})) as Partial<Dashboard> & { error?: string; message?: string };
    if (!response.ok) { if (body.error) setError(body.error); return; }
    if (Array.isArray(body.offers)) { setData(body as Dashboard); return; }
    if (local) setData((current) => (current ? local(current) : current));
    if (body.message) setNotice(body.message);
  }, []);

  const fetchNewModels = async () => {
    if (data?.publicPreview) {
      setModelFetchMessage("The public beta refreshes its catalogue automatically. New model scans are managed by Baseline.");
      return;
    }
    setModelFetching(true);
    setModelFetchMessage("Starting an official catalogue scan...");
    setError("");
    try {
      let response = await fetch("/api/tracker?action=models", { method: "POST" });
      if (!response.ok) {
        const body = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(body.error ?? "The model catalogue refresh could not start.");
      }
      const first = await response.json() as Dashboard & { message?: string };
      if (!Array.isArray(first.offers)) {
        setModelFetchMessage(first.message ?? "Catalogue scan started.");
        return;
      }
      let next: Dashboard = first;
      setData(next);
      for (let attempt = 0; attempt < 100 && next.modelRefresh?.status === "running"; attempt += 1) {
        setModelFetchMessage("Checking official manufacturer catalogues... You can keep browsing.");
        await new Promise((resolve) => window.setTimeout(resolve, 3000));
        response = await fetch("/api/tracker", { cache: "no-store" });
        if (!response.ok) continue;
        next = await response.json() as Dashboard;
        setData(next);
      }
      const result = next.modelRefresh;
      if (result?.status === "failed") throw new Error("The official catalogue scan did not finish. Please try again.");
      if (result?.status === "running") {
        setModelFetchMessage("The scan is continuing in the background. Results will appear automatically.");
      } else if (result) {
        setModelFetchMessage(`Catalogue refreshed: ${result.scanned} models checked, ${result.verified} officially verified, ${result.images} official images updated.`);
      } else {
        setModelFetchMessage("Catalogue and retailer listings refreshed.");
      }
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "The model catalogue refresh failed.";
      setError(message);
      setModelFetchMessage(message);
    } finally {
      setModelFetching(false);
    }
  };

  const checkNow = async () => {
    if (data?.publicPreview) return;
    setChecking(true);
    setError("");
    try {
      const response = await fetch("/api/tracker?action=check", { method: "POST" });
      if (!response.ok) {
        const body = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(body.error ?? "Price check failed. Please try again.");
      }
      const next = await response.json() as Dashboard & { message?: string };
      if (!Array.isArray(next.offers)) {
        setNotice(next.message ?? "Price check started.");
        return;
      }
      setData(next);
      const newDrops = next.offers.filter((offer) =>
        offer.currentPrice !== null && offer.previousPrice !== null && offer.currentPrice < offer.previousPrice,
      );
      if (notifications && newDrops.length) {
        new Notification("Baseline found a price drop", {
          body: `${newDrops[0].title} is now ${money.format(newDrops[0].currentPrice ?? 0)} at ${newDrops[0].store}.`,
        });
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Price check failed");
    } finally {
      setChecking(false);
    }
  };

  const toggleNotifications = async () => {
    if (!notifications) {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") return;
      localStorage.setItem("baseline-notifications", "on");
      setNotifications(true);
      new Notification("Baseline alerts are on", { body: "You’ll be notified when a fresh check finds a lower price." });
    } else {
      localStorage.setItem("baseline-notifications", "off");
      setNotifications(false);
    }
  };

  const saveTarget = async (modelKey: string, market: "new" | "used" = "new") => {
    const value = Number(targetDraft);
    if (!Number.isFinite(value) || value <= 0) return;
    if (data?.publicPreview) {
      setData((current) => {
        if (!current) return current;
        const next = market === "used"
          ? { ...current, usedTargets: { ...current.usedTargets, [modelKey]: value } }
          : { ...current, targets: { ...current.targets, [modelKey]: value } };
        writePublicPreferences(publicPreferencesFromDashboard(next));
        return next;
      });
      setEditing(null);
      return;
    }
    const response = await fetch("/api/tracker", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ modelKey, targetPrice: value, market }),
    });
    await adoptAnswer(response, (current) => market === "used"
      ? { ...current, usedTargets: { ...current.usedTargets, [modelKey]: value } }
      : { ...current, targets: { ...current.targets, [modelKey]: value } });
    setEditing(null);
  };

  const targetEditor: TargetEditor = {
    editingKey: editing,
    draft: targetDraft,
    setDraft: setTargetDraft,
    start: (editingKey, target) => { setEditing(editingKey); setTargetDraft(String(target)); },
    save: saveTarget,
  };

  const toggleRetailer = async (retailerKey: string, enabled: boolean) => {
    const response = await fetch("/api/tracker", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ retailerKey, enabled }),
    });
    await adoptAnswer(response, (current) => {
      const retailers = current.retailers.map((retailer) => (retailer.key === retailerKey ? { ...retailer, enabled } : retailer));
      return { ...current, retailers, stores: retailers.filter((retailer) => retailer.enabled && retailer.kind !== "manual").map((retailer) => retailer.name) };
    });
  };

  const changeGripSize = async (gripSize: GripSize) => {
    catalogue.resetPaging();
    if (data?.publicPreview) {
      setData((current) => {
        if (!current) return current;
        const next = { ...current, gripSize };
        writePublicPreferences(publicPreferencesFromDashboard(next));
        return next;
      });
      return;
    }
    const response = await fetch("/api/tracker", {
      method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ gripSize }),
    });
    await adoptAnswer(response, (current) => ({ ...current, gripSize }));
  };

  const refreshSelectedModel = useCallback(async (modelKey: string) => {
    if (data?.publicPreview) return;
    const lastRefresh = modelRefreshTimes.current.get(modelKey) ?? 0;
    if (Date.now() - lastRefresh < 10 * 60 * 1000) return;
    modelRefreshTimes.current.set(modelKey, Date.now());
    setRefreshingModels((current) => new Set(current).add(modelKey));
    try {
      const response = await fetch(`/api/tracker?action=model&modelKey=${encodeURIComponent(modelKey)}`, { method: "POST" });
      if (response.ok) {
        const body = await response.json() as Partial<Dashboard>;
        if (Array.isArray(body.offers)) setData(body as Dashboard);
      } else modelRefreshTimes.current.delete(modelKey);
    } catch {
      modelRefreshTimes.current.delete(modelKey);
    } finally {
      setRefreshingModels((current) => {
        const next = new Set(current);
        next.delete(modelKey);
        return next;
      });
    }
  }, [data?.publicPreview]);

  const replaceFrame = async (slot: number, selectedModelKey: string) => {
    if (data?.publicPreview) {
      setData((current) => {
        if (!current) return current;
        const modelOrder = [...current.modelOrder];
        if (modelOrder.some((modelKey, index) => index !== slot && modelKey === selectedModelKey)) return current;
        modelOrder[slot] = selectedModelKey;
        const next = { ...current, modelOrder };
        writePublicPreferences(publicPreferencesFromDashboard(next));
        return next;
      });
      return;
    }
    const response = await fetch("/api/tracker", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ slot, selectedModelKey }),
    });
    await adoptAnswer(response, (current) => {
      const modelOrder = [...current.modelOrder];
      modelOrder[slot] = selectedModelKey;
      return { ...current, modelOrder };
    });
    void refreshSelectedModel(selectedModelKey);
  };

  const replaceFeaturedFrame = async (featuredBrand: Exclude<BrandKey, "all">, featuredSlot: number, selectedModelKey: string) => {
    const response = await fetch("/api/tracker", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ featuredBrand, featuredSlot, selectedModelKey }),
    });
    await adoptAnswer(response, (current) => {
      const picks = [...(current.brandPicks?.[featuredBrand] ?? [])];
      picks[featuredSlot] = selectedModelKey;
      return { ...current, brandPicks: { ...current.brandPicks, [featuredBrand]: picks } };
    });
    void refreshSelectedModel(selectedModelKey);
  };

  const changeMarket = (market: MarketTab) => {
    setActiveMarket(market);
    window.requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: "smooth" }));
  };

  // A racquet's name or photo opens its specs; "Browse every retailer" opens its prices.
  const openRacquet = (modelKey: string) => { setRacquetTab("specs"); setRacquetAlertOpen(false); setRetailerModelKey(modelKey); };
  const showRetailers = (modelKey: string) => { setRacquetTab("retailers"); setRacquetAlertOpen(false); setRetailerModelKey(modelKey); };
  const openRacquetAlert = (modelKey: string) => { setRacquetTab("specs"); setRacquetAlertOpen(true); setRetailerModelKey(modelKey); };

  const toggleCompare = (modelKey: string) => {
    const isAdding = !compareKeys.includes(modelKey) && compareKeys.length < maxCompareFrames;
    if (isAdding) void refreshSelectedModel(modelKey);
    setCompareKeys((current) => current.includes(modelKey)
      ? current.filter((key) => key !== modelKey)
      : current.length < maxCompareFrames ? [...current, modelKey] : current);
  };

  const compareCoachPicks = (modelKeys: string[]) => {
    const uniqueKeys = [...new Set(modelKeys)].slice(0, maxCompareFrames);
    setActiveMarket("retail");
    setCompareKeys(uniqueKeys);
    setComparisonOpen(uniqueKeys.length >= 2);
    uniqueKeys.forEach((modelKey) => { void refreshSelectedModel(modelKey); });
  };

  const racquetCards: RacquetCardContext = {
    data,
    specs: resolvedRacquetSpecs,
    loading,
    activeBrand,
    compareKeys,
    refreshingModels,
    targetEditor,
    onToggleCompare: toggleCompare,
    onDealOpen: () => trackAnalytics("deal_open"),
    onShowRetailers: showRetailers,
    onOpenRacquet: openRacquet,
    onOpenAlert: openRacquetAlert,
  };
  const openCoach = () => { trackAnalytics("coach_open"); setCoachOpen(true); };
  const browseRacquets = () => {
    setActiveBrand("catalogue");
    catalogue.resetPaging();
    document.getElementById("browse-market")?.scrollIntoView({ behavior: "smooth" });
  };
  // The phone's bottom bar. Coming from the Used market, the retail sections are
  // not on the page until it has redrawn, so the scroll waits for the next frame.
  const goToRetail = (view: BrandViewKey | null, anchor: string) => {
    setActiveMarket("retail");
    if (view) setActiveBrand(view);
    window.requestAnimationFrame(() => document.getElementById(anchor)?.scrollIntoView({ behavior: "smooth" }));
  };
  // The page's own "#top" style links scroll without adding a step to the browser's
  // history, so Back never has to pass through steps that change nothing on screen.
  const scrollToAnchor = (event: React.MouseEvent<HTMLAnchorElement>) => {
    const target = document.getElementById(event.currentTarget.hash.slice(1));
    if (!target) return;
    event.preventDefault();
    target.scrollIntoView({ behavior: "smooth" });
  };
  const hideStartHere = () => {
    setShowStartHere(false);
    try { localStorage.setItem(startHereKey, "hidden"); } catch { /* hiding for this visit is enough */ }
  };
  // Admin-only controls wait until the dashboard says this is not the public preview.
  const adminView = data ? !data.publicPreview : false;
  const moreActive = moreSections.some((section) => section.key === activeBrand);
  const learnActive = activeBrand === "guide" || activeBrand === "string-guide";
  const racquetBrandActive = activeBrand === "catalogue" || brandList.includes(activeBrand as Exclude<BrandKey, "all">);
  const affiliateLinksOn = hasAffiliateLinks(data);
  // The status line warns about earlier prices only where the section on screen shows some.
  const sectionOffers = activeBrand === "strings" ? data?.stringOffers
    : activeBrand === "balls" ? data?.ballOffers
    : activeBrand === "shoes" ? data?.shoeOffers
    : activeBrand === "accessories" ? data?.accessoryOffers
    : activeBrand === "special" ? data?.specialOffers ?? data?.offers
    : learnActive ? []
    : racquetOffersOnScreen(activeBrand, data ?? {}, modelBrand);

  return (
    <main>
      <header className="topbar">
        <a className="brand" href={activeMarket === "retail" ? "#top" : "#used-top"} onClick={scrollToAnchor} aria-label="Baseline home">
          <span className="brand-mark" aria-hidden="true"><i /><i /><i /></span>
          BASELINE
        </a>
        <nav className="market-tabs" aria-label="Marketplace view">
          <button className={activeMarket === "retail" ? "active" : ""} aria-pressed={activeMarket === "retail"} onClick={() => changeMarket("retail")}>New retail</button>
          <button className={activeMarket === "used" ? "active" : ""} aria-pressed={activeMarket === "used"} onClick={() => changeMarket("used")}>Used market</button>
        </nav>
        <div className="top-actions">
          <span className="status-dot"><i /> {activeMarket === "retail" ? `Watching ${data?.stores.length ?? 5} stores` : `${data?.usedOffers.length ?? 0} verified used listings`}</span>
          {data?.publicPreview && <span className="beta-badge">Public beta</span>}
          {adminView && <button className="analytics-button" onClick={() => openAnalytics(analyticsDays)}>Analytics</button>}
          <label className="top-grip-select">
            <span>Grip</span>
            <select value={data?.gripSize ?? "L3"} onChange={(event) => changeGripSize(event.target.value as GripSize)} aria-label="Preferred grip size">
              {gripOptions.map((option) => <option value={option.key} key={`top-${option.key}`}>{option.key} — {option.inches}</option>)}
            </select>
          </label>
          <TermHelp term="grip" label="How to find your grip size" />
          <button className="settings-button" onClick={() => setSettingsOpen(true)} aria-label={adminView ? "Open tracker settings" : "Open my Baseline preferences"}><span className="settings-desktop-label">{adminView ? "Settings" : "My picks"}</span><span className="settings-mobile-label" aria-hidden="true">☰</span></button>
          {activeMarket === "retail" ? (
            adminView && <button className={`alert-toggle ${notifications ? "on" : ""}`} onClick={toggleNotifications}>
              <span aria-hidden="true">{notifications ? "●" : "○"}</span>
              {notifications ? "Alerts on" : "Turn on alerts"}
            </button>
          ) : <a className="alert-toggle buyer-link" href="#buyer-checklist" onClick={scrollToAnchor}>Buyer checklist</a>}
        </div>
      </header>

      {analyticsOpen && !data?.publicPreview && <AnalyticsPanel analytics={analytics} loading={analyticsLoading} days={analyticsDays} onDaysChange={(days) => void openAnalytics(days)} onClose={() => setAnalyticsOpen(false)} />}

      {settingsOpen && <SettingsPanel
        data={data}
        marketplaces={marketplaceHealth}
        installContext={installContext}
        installPrompt={installPrompt}
        onInstall={installBaseline}
        onReplaceFrame={replaceFrame}
        onReplaceFeaturedFrame={replaceFeaturedFrame}
        onGripSizeChange={changeGripSize}
        onToggleRetailer={toggleRetailer}
        onClose={() => setSettingsOpen(false)}
      />}

      {activeMarket === "retail" ? <>
      <RetailHero
        data={data}
        loading={loading}
        checking={checking}
        error={error}
        notice={notice}
        opportunities={opportunityChoices}
        opportunityMode={opportunityMode}
        specs={resolvedRacquetSpecs}
        onCheckNow={checkNow}
        onOpportunityModeChange={setOpportunityMode}
        onShowRetailers={showRetailers}
        onOpenRacquet={openRacquet}
        showStartHere={showStartHere}
        search={<RacquetSearch data={data} specs={resolvedRacquetSpecs} onOpenRacquet={openRacquet} />}
        onStartCoach={openCoach}
        onBrowseRacquets={browseRacquets}
        onHideStartHere={hideStartHere}
      />

      <section className="watchlist" id="browse-market">
        <div className="browse-navigation">
          <nav className="brand-nav" aria-label="Browse equipment categories">
            <button className={activeBrand === "all" ? "active" : ""} aria-pressed={activeBrand === "all"} onClick={() => setActiveBrand("all")}>My watchlist</button>
            <button className={racquetBrandActive ? "active" : ""} aria-pressed={racquetBrandActive} onClick={() => { if (!racquetBrandActive) setActiveBrand("catalogue"); catalogue.resetPaging(); }}>Racquets</button>
            <button className={activeBrand === "strings" ? "active" : ""} aria-pressed={activeBrand === "strings"} onClick={() => { setActiveBrand("strings"); stringMarket.resetPaging(); }}>Strings</button>
            <button className={learnActive ? "active" : ""} aria-pressed={learnActive} onClick={() => { if (!learnActive) setActiveBrand("guide"); }}>Learn</button>
            <button className={`brand-nav-more ${moreActive ? "active" : ""}`} aria-expanded={moreOpen || moreActive} aria-controls="brand-nav-more" onClick={() => setMoreOpen((open) => !open)}>Shoes &amp; more <span aria-hidden="true">{moreOpen || moreActive ? "▴" : "▾"}</span></button>
          </nav>
          {(moreOpen || moreActive) && <nav className="brand-subnav" id="brand-nav-more" aria-label="More equipment">
            {moreSections.map((section) => <button key={section.key} className={activeBrand === section.key ? "active" : ""} aria-pressed={activeBrand === section.key} onClick={() => {
              setActiveBrand(section.key);
              if (section.key === "balls") ballMarket.resetPaging();
              if (section.key === "shoes") shoeMarket.resetPaging();
              if (section.key === "accessories") accessoryMarket.resetPaging();
            }}>{section.label}</button>)}
          </nav>}
          {learnActive && <nav className="brand-subnav" aria-label="Guides">
            <button className={activeBrand === "guide" ? "active" : ""} aria-pressed={activeBrand === "guide"} onClick={() => setActiveBrand("guide")}>Racquet guide</button>
            <button className={activeBrand === "string-guide" ? "active" : ""} aria-pressed={activeBrand === "string-guide"} onClick={() => setActiveBrand("string-guide")}>String guide</button>
          </nav>}
        </div>
        <SourceHealth data={data} staleHere={stalePriceCount(sectionOffers)} />
        <div className="section-heading">
          <div>
            <p className="eyebrow">{browseHeadings[activeBrand]?.eyebrow ?? `${activeBrand.toUpperCase()} RACQUETS`}</p>
            <h2>{browseHeadings[activeBrand]?.title ?? `The best of ${activeBrand}, in one place.`}</h2>
          </div>
          <div className="legend">{browseLegends[activeBrand] ?? <><span className="deal-dot" /> Below target <span className="stock-dot" /> In stock</>}</div>
        </div>
        <AffiliateNote show={affiliateLinksOn && activeBrand !== "guide"} />

        {activeBrand === "guide" ? <RacquetGuide />
          : activeBrand === "string-guide" ? <StringGuide examples={stringMarket.guideExamples} />
          : activeBrand === "strings" ? <StringMarket market={stringMarket} loading={loading} />
          : activeBrand === "balls" ? <BallMarket market={ballMarket} loading={loading} />
          : activeBrand === "shoes" ? <ShoeMarket market={shoeMarket} loading={loading} />
          : activeBrand === "accessories" ? <AccessoryMarket market={accessoryMarket} loading={loading} />
          : activeBrand === "special" ? <SpecialEditionMarket market={specialEditions} gripSize={data?.gripSize ?? "L3"} loading={loading} specs={resolvedRacquetSpecs} onOpenRacquet={openRacquet} />
          : <RacquetBrowser
            catalogue={catalogue}
            cards={racquetCards}
            modelFetch={{ fetching: modelFetching, checking, message: modelFetchMessage, onFetch: fetchNewModels }}
            onBrandChange={setActiveBrand}
            onGripSizeChange={changeGripSize}
          />}
      </section>

      <section className="how-it-works">
        <p className="eyebrow">HOW IT WORKS</p>
        <div className="steps">
          <div><span>01</span><strong>We check</strong><p>Canadian tennis stores, every 3 hours.</p></div>
          <div><span>02</span><strong>We compare</strong><p>{activeBrand === "accessories" ? "Only in-stock racquet accessories in CAD, grouped across retailers." : activeBrand === "balls" ? "Only matching tennis-ball packages in CAD—never a single can against a case." : activeBrand === "shoes" ? "Only in-stock tennis shoes in CAD, priced for the size you pick." : activeBrand === "strings" ? "Only in-stock tennis strings in CAD, grouped by family and gauge." : "Only new, in-stock frames in CAD—no demo noise."}</p></div>
          <div><span>03</span><strong>You save</strong><p>Set a target price, then buy straight from the store.</p></div>
        </div>
      </section>
      </> : <UsedMarket
        board={usedBoard}
        data={data}
        loading={loading}
        checking={checking}
        marketplaces={marketplaceHealth}
        specs={resolvedRacquetSpecs}
        targetEditor={targetEditor}
        onCheckNow={checkNow}
        onGripSizeChange={changeGripSize}
        onOpenRacquet={openRacquet}
      />}

      <nav className="mobile-dock" aria-label="Quick navigation">
        <button aria-current={activeMarket === "retail" && activeBrand === "all" ? "page" : undefined} onClick={() => goToRetail("all", "top")}><span aria-hidden="true">⌂</span>Home</button>
        <button aria-current={activeMarket === "retail" && racquetBrandActive ? "page" : undefined} onClick={() => goToRetail(racquetBrandActive ? null : "catalogue", "browse-market")}><span aria-hidden="true">⌕</span>Racquets</button>
        <button aria-current={activeMarket === "used" ? "page" : undefined} onClick={() => changeMarket("used")}><span aria-hidden="true">♲</span>Used</button>
        <button disabled={compareKeys.length < 2} onClick={() => setComparisonOpen(true)}><span aria-hidden="true">⇄</span>Compare{compareKeys.length ? ` (${compareKeys.length})` : ""}</button>
      </nav>

      {imagePreviewKey && <ImagePreviewDialog
        modelKey={imagePreviewKey}
        modelName={data?.modelNames[imagePreviewKey] ?? imagePreviewKey}
        spec={resolvedRacquetSpecs[imagePreviewKey]}
        onClose={() => setImagePreviewKey(null)}
      />}

      {retailerModelKey && <RetailerDialog
        modelKey={retailerModelKey}
        data={data}
        offers={retailerModelOffers}
        alertPrice={retailerModelAlertPrice}
        spec={resolvedRacquetSpecs[retailerModelKey]}
        tab={racquetTab}
        alertOpen={racquetAlertOpen}
        compared={compareKeys.includes(retailerModelKey)}
        compareFull={compareKeys.length >= maxCompareFrames}
        onTabChange={setRacquetTab}
        onToggleCompare={toggleCompare}
        onPreviewImage={setImagePreviewKey}
        onAlertSaved={(mode) => trackAnalytics("alert_set", mode)}
        onClose={() => setRetailerModelKey(null)}
      />}

      {activeMarket === "retail" && compareKeys.length > 0 && <CompareTray
        compareKeys={compareKeys}
        modelNames={data?.modelNames}
        onRemove={toggleCompare}
        onClear={() => setCompareKeys([])}
        onOpen={() => setComparisonOpen(true)}
      />}

      {comparisonOpen && <ComparisonDialog
        compareKeys={compareKeys}
        data={data}
        specs={resolvedRacquetSpecs}
        refreshingModels={refreshingModels}
        onPreviewImage={setImagePreviewKey}
        onClose={() => setComparisonOpen(false)}
      />}

      <BaselineCoach
        models={coachModels}
        strings={coachStrings}
        gripLabel={gripLabel(data?.gripSize ?? "L3")}
        raised={activeMarket === "retail" && compareKeys.length > 0}
        compact={coachCompact}
        open={coachOpen}
        onOpenChange={(open) => (open ? openCoach() : setCoachOpen(false))}
        onCompare={compareCoachPicks}
        onComplete={(focus) => trackAnalytics("coach_complete", focus)}
        affiliateLinksOn={affiliateLinksOn}
      />

      <footer>
        <a className="brand footer-brand" href={activeMarket === "retail" ? "#top" : "#used-top"} onClick={scrollToAnchor}><span className="brand-mark"><i /><i /><i /></span> BASELINE</a>
        <p>{activeMarket === "retail" ? "Prices can change between checks. Shipping and tax are confirmed at the retailer." : "Used listings can change quickly. Inspect the frame and use buyer-protected payment."}{affiliateLinksOn && <> <a className="footer-disclosure" href={affiliateDisclosurePath}>Affiliate disclosure</a></>}</p>
        <span><a className="footer-disclosure" href="/tennis-racquets/">All racquets</a> · CAD · CANADA</span>
      </footer>
    </main>
  );
}
