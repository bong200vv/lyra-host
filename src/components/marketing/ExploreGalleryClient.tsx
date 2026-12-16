"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { RotateCcw, Search } from "lucide-react";
import { ShowcaseCard } from "./ShowcaseCard";
import {
  filterAndSortPublicShowcases,
  normalizeExploreFormat,
  normalizeExploreQuery,
  normalizeExploreSort,
  type ExploreSortOption,
  type PublicShowcaseCardDto,
} from "./showcase-types";

export interface ExploreGalleryClientProps {
  initialShowcases: PublicShowcaseCardDto[];
  initialHasFullCatalog: boolean;
  initialQuery: string;
  initialFormat: string;
  initialSort: ExploreSortOption;
  isAuthenticated: boolean;
}

const FORMAT_FILTER_OPTIONS = [
  { value: "all", label: "All formats" },
  { value: "visual_novel", label: "Visual novel" },
  { value: "character_codex", label: "Character codex" },
  { value: "storyboard", label: "Storyboard" },
  { value: "world_atlas", label: "World atlas" },
] as const;

const SORT_OPTIONS: ReadonlyArray<{ value: ExploreSortOption; label: string }> =
  [
    { value: "popular", label: "Most popular" },
    { value: "newest", label: "Newest" },
  ];

function buildExploreUrl(
  q: string,
  format: string,
  sort: ExploreSortOption,
): string {
  const params = new URLSearchParams();
  const cleanQ = normalizeExploreQuery(q);
  const cleanFormat = normalizeExploreFormat(format);
  const cleanSort = normalizeExploreSort(sort);

  if (cleanQ) {
    params.set("q", cleanQ);
  }
  if (cleanFormat !== "all") {
    params.set("format", cleanFormat);
  }
  if (cleanSort !== "popular") {
    params.set("sort", cleanSort);
  }

  const queryString = params.toString();
  return queryString ? `/explore?${queryString}` : "/explore";
}

export function ExploreGalleryClient({
  initialShowcases,
  initialHasFullCatalog,
  initialQuery,
  initialFormat,
  initialSort,
  isAuthenticated,
}: ExploreGalleryClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlQuery = normalizeExploreQuery(
    searchParams ? (searchParams.get("q") ?? undefined) : initialQuery,
  );
  const urlFormat = normalizeExploreFormat(
    searchParams ? (searchParams.get("format") ?? undefined) : initialFormat,
  );
  const urlSort = normalizeExploreSort(
    searchParams ? (searchParams.get("sort") ?? undefined) : initialSort,
  );

  const [catalog, setCatalog] =
    useState<PublicShowcaseCardDto[]>(initialShowcases);
  const [hasFullCatalog, setHasFullCatalog] = useState<boolean>(
    initialHasFullCatalog,
  );
  const [query, setQuery] = useState(urlQuery);
  const [format, setFormat] = useState(urlFormat);
  const [sort, setSort] = useState<ExploreSortOption>(urlSort);
  const queryRef = useRef(query);
  queryRef.current = query;
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setCatalog(initialShowcases);
    setHasFullCatalog(initialHasFullCatalog);
  }, [initialShowcases, initialHasFullCatalog]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (debounceTimerRef.current !== null) {
      return;
    }
    if (
      typeof window !== "undefined" &&
      window.location.pathname === "/explore"
    ) {
      const windowParams = new URLSearchParams(window.location.search);
      const windowQuery = normalizeExploreQuery(
        windowParams.get("q") ?? undefined,
      );
      const windowFormat = normalizeExploreFormat(
        windowParams.get("format") ?? undefined,
      );
      const windowSort = normalizeExploreSort(
        windowParams.get("sort") ?? undefined,
      );
      if (
        windowQuery !== urlQuery ||
        windowFormat !== urlFormat ||
        windowSort !== urlSort
      ) {
        // Stale low-priority startTransition from an earlier rapid keystroke/change
        return;
      }
    }
    if (normalizeExploreQuery(queryRef.current) !== urlQuery) {
      setQuery(urlQuery);
    }
    setFormat(urlFormat);
    setSort(urlSort);
  }, [urlQuery, urlFormat, urlSort]);

  const visibleShowcases = useMemo(
    () =>
      filterAndSortPublicShowcases(catalog, {
        q: query,
        format,
        sort,
      }),
    [catalog, query, format, sort],
  );

  const currentUrl = buildExploreUrl(query, format, sort);
  const hasActiveFilters =
    normalizeExploreQuery(query).length > 0 ||
    format !== "all" ||
    sort !== "popular";

  function syncUrl(
    nextQuery: string,
    nextFormat: string,
    nextSort: ExploreSortOption,
    immediate = false,
  ) {
    if (
      typeof window === "undefined" ||
      window.location.pathname !== "/explore"
    ) {
      return;
    }
    const nextUrl = buildExploreUrl(nextQuery, nextFormat, nextSort);
    const currentFull = `${window.location.pathname}${window.location.search}`;
    if (currentFull === nextUrl) {
      return;
    }

    if (hasFullCatalog) {
      window.history.replaceState(null, "", nextUrl);
      return;
    }

    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    if (immediate) {
      router.replace(nextUrl, { scroll: false });
      return;
    }

    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      router.replace(nextUrl, { scroll: false });
    }, 150);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    syncUrl(query, format, sort, true);
  }

  function handleReset() {
    setQuery("");
    setFormat("all");
    setSort("popular");
    syncUrl("", "all", "popular", true);
  }

  const controlClass =
    "min-h-11 w-full min-w-0 rounded-md border border-stage-border bg-stage-surface px-3 py-2.5 text-base text-stage-ink placeholder:text-stage-muted focus:border-stage-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stage-ink";

  return (
    <div className="space-y-8">
      <form
        role="search"
        method="GET"
        action="/explore"
        onSubmit={handleSubmit}
        className="grid grid-cols-1 gap-4 border-y border-stage-border py-5 md:grid-cols-12 md:items-end"
      >
        <div className="min-w-0 md:col-span-5">
          <label
            htmlFor="explore-search"
            className="mb-1.5 block text-xs font-semibold text-stage-ink"
          >
            Search showcases
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stage-muted"
              aria-hidden="true"
            />
            <input
              id="explore-search"
              name="q"
              type="search"
              value={query}
              onChange={(event) => {
                const next = event.target.value;
                setQuery(next);
                syncUrl(next, format, sort, false);
              }}
              placeholder="Title, genre, tag, or @creator..."
              maxLength={100}
              className={`${controlClass} pl-9`}
            />
          </div>
        </div>

        <div className="min-w-0 md:col-span-3">
          <label
            htmlFor="explore-format"
            className="mb-1.5 block text-xs font-semibold text-stage-ink"
          >
            Format
          </label>
          <select
            id="explore-format"
            name="format"
            value={format}
            onChange={(event) => {
              const next = normalizeExploreFormat(event.target.value);
              setFormat(next);
              syncUrl(query, next, sort, true);
            }}
            className={controlClass}
          >
            {FORMAT_FILTER_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-0 md:col-span-2">
          <label
            htmlFor="explore-sort"
            className="mb-1.5 block text-xs font-semibold text-stage-ink"
          >
            Sort by
          </label>
          <select
            id="explore-sort"
            name="sort"
            value={sort}
            onChange={(event) => {
              const next = normalizeExploreSort(event.target.value);
              setSort(next);
              syncUrl(query, format, next, true);
            }}
            className={controlClass}
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 md:col-span-2 md:justify-end">
          <button
            type="submit"
            className="inline-flex min-h-11 flex-1 items-center justify-center rounded-md border border-transparent bg-vermilion px-4 py-2.5 text-sm font-semibold text-paper-elevated transition-colors duration-150 ease-editorial hover:bg-vermilion-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stage-ink md:flex-initial"
          >
            Apply filters
          </button>

          {hasActiveFilters ? (
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md border border-stage-border bg-stage-surface px-3 py-2.5 text-xs font-semibold text-stage-ink transition-colors duration-150 ease-editorial hover:border-stage-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stage-ink"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Reset filters</span>
            </button>
          ) : null}
        </div>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-stage-muted tabular-nums">
        <p role="status">
          Showing {visibleShowcases.length} public{" "}
          {visibleShowcases.length === 1 ? "showcase" : "showcases"}
        </p>
        {hasActiveFilters ? (
          <button
            type="button"
            onClick={handleReset}
            className="rounded-sm text-xs font-semibold text-stage-ink underline underline-offset-4 hover:text-stage-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stage-ink"
          >
            Clear active filters
          </button>
        ) : null}
      </div>

      {visibleShowcases.length === 0 ? (
        <div className="rounded-lg border border-stage-border bg-stage-surface p-8 text-center">
          <p className="font-display text-lg font-semibold text-stage-ink">
            No public showcases match your current filters
          </p>
          <p className="mx-auto mt-2 max-w-[52ch] text-sm text-stage-muted">
            Try clearing your search term or selecting all formats to browse
            every published community showcase.
          </p>
          {hasActiveFilters ? (
            <div className="mt-5">
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex min-h-11 items-center justify-center rounded-md border border-stage-border bg-stage-ground px-4 py-2.5 text-sm font-semibold text-stage-ink transition-colors duration-150 ease-editorial hover:border-stage-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stage-ink"
              >
                Reset filters
              </button>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {visibleShowcases.map((item, idx) => (
            <ShowcaseCard
              key={item.id}
              item={item}
              theme="stage"
              headingLevel="h2"
              isAuthenticated={isAuthenticated}
              returnPath={currentUrl}
              showAuthor={true}
              showFork={true}
              cardIndex={idx}
            />
          ))}
        </div>
      )}
    </div>
  );
}
