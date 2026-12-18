import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUpRight, ArrowRight, ChevronDown, PackageOpen, Search, SlidersHorizontal, X } from 'lucide-react';
import { Link, useLocation, useNavigationType, useSearchParams } from 'react-router-dom';
import { productAPI, errorMessage } from '../services/api';
import { canCustomize, catalogPath, catalogTitle, choicePrice, itemPrice, rupees } from '../services/catalogDisplay';
import PolicyVideo from './PolicyVideo';
import { CatalogSkeleton } from './LoadingSkeletons';
import CatalogPhoto from './CatalogPhoto';
import { apparelTypes, catalogTypes, posterTypes, publicProductType } from '../../shared/catalogTypes';
import { customRequestOnly } from '../../shared/requestPricing';

const collections = [
  ['Tote Bags', 'Totes', 'archive-koi.webp'], ['Apparel', 'Apparel', 'archive-prism.webp'],
  ['Accessories', 'Badges', 'archive-badge.webp', 'badge'],
  ['Accessories', 'Accessories', 'archive-locket.webp'],
];
const posterCover = '/images/catalog/posters/radiohead-collage.jpg';
const typeNames = Object.fromEntries(Object.entries(catalogTypes).map(([key, value]) => [key, value[1]]));
const pretty = value => value.replaceAll('-', ' ').replace(/^./u, c => c.toUpperCase());
const catalogQueries = { designs: { limit: 4 }, favorites: { limit: 3, placement: 'favorites' }, arrivals: { limit: 3, placement: 'new' } };
const collectionPath = (category, type) => `/shop?${type ? `type=${type}` : `category=${encodeURIComponent(category)}`}`;
const browsePositions = new Map();

export function useCatalogRefresh(enabled = true) {
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt(value => value + 1), []);
  useEffect(() => {
    if (!enabled) return undefined;
    const refreshOnReturn = () => { if (!document.hidden) retry(); };
    document.addEventListener('visibilitychange', refreshOnReturn);
    return () => document.removeEventListener('visibilitychange', refreshOnReturn);
  }, [enabled, retry]);
  return [attempt, retry];
}

export function useCatalog(params, keepResults = false) {
  const key = JSON.stringify(params);
  const refreshOnReturn = params?.showcase === true;
  const [attempt, retry] = useCatalogRefresh(refreshOnReturn);
  const [state, setState] = useState({});
  useEffect(() => {
    if (key === 'null') return undefined;
    const request = new AbortController();
    setState(previous => ({ key, loading: true, data: keepResults || (refreshOnReturn && previous.key === key) ? previous.data : undefined }));
    productAPI.getAll(JSON.parse(key), request.signal).then(data => { if (!request.signal.aborted) setState({ key, data }); })
      .catch(error => { if (!request.signal.aborted) setState({ key, error: errorMessage(error) }); });
    return () => request.abort();
  }, [key, attempt, keepResults, refreshOnReturn]);
  return { ...(key === 'null' ? {} : state.key === key ? state : { loading: true, data: keepResults ? state.data : undefined }), retry };
}
export function ProductCard({ product, priority = false, browse }) {
  const [broken, setBroken] = useState(false);
  const outOfStock = !product.inStock && !product.upcoming;
  const highlightUpcoming = product.upcoming && !apparelTypes.includes(product.productType);
  const customOnly = customRequestOnly(product) && canCustomize(product);
  const price = itemPrice(choicePrice(product, undefined, customOnly));
  const rememberPosition = event => {
    if (!browse || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (browsePositions.size >= 30) browsePositions.delete(browsePositions.keys().next().value);
    browsePositions.set(browse.key, { resultId: product._id, offset: event.currentTarget.getBoundingClientRect().top });
  };
  return <article className="gb-product-card"><Link id={browse ? `design-${product._id}` : undefined} to={catalogPath(product)} onClick={rememberPosition} state={browse ? { returnTo: browse.path, browseKey: browse.key, resultId: product._id } : undefined}>
    <div className="gb-product-image">{broken || !product.image ? <span>Photo unavailable</span> : <CatalogPhoto src={product.image} sizes="(max-width: 688px) calc(50vw - 22px), (max-width: 1080px) 31vw, 300px" alt={product.imageAlt || product.name} loading={priority ? 'eager' : 'lazy'} fetchPriority={priority ? 'high' : undefined} decoding="async" onError={() => setBroken(true)} />}{highlightUpcoming && <span className="gb-tag">Coming soon</span>}{customOnly ? <span className="gb-tag">Custom order only</span> : outOfStock && <span className="gb-tag gb-tag-sold-out">Out of stock</span>}</div>
    <div className="gb-card-content"><span className="gb-kicker">{posterTypes.includes(product.productType) ? 'Poster' : typeNames[product.productType] || product.category}</span><h3>{catalogTitle(product)}</h3><p>{highlightUpcoming ? `Estimated · ${price}` : price}{product.productType === 'a4-poster' && ' for A4'}</p><ArrowUpRight aria-hidden="true" size={18} /></div>
  </Link></article>;
}
function CatalogState({ state, empty, priority = false, browse }) {
  if (state.loading && !state.data) return <CatalogSkeleton />;
  if (state.error) return <div className="gb-empty" role="alert">{state.error} <button className="gb-text-link" onClick={state.retry}>Retry catalog</button></div>;
  if (state.loading && !state.data?.products.length) return null;
  if (!state.data?.products.length) return empty && <div className="gb-empty"><PackageOpen aria-hidden="true" />{empty}</div>;
  return <div className="gb-card-grid" aria-busy={state.loading || undefined}>{state.data.products.map((product, index) => <ProductCard key={product._id} product={product} priority={priority && index === 0} browse={browse} />)}</div>;
}
function mixedOriginals(products) {
  const groups = new Map();
  for (const product of products) {
    const type = posterTypes.includes(product.productType) ? 'Posters' : publicProductType(product.productType) || product.category;
    const group = groups.get(type) || [];
    group.push(product);
    groups.set(type, group);
  }
  const selections = [...groups.values()];
  return [0, 1, 2, 3].flatMap(index => selections.map(group => group[index]).filter(Boolean)).slice(0, 4);
}
export function Home() {
  const featured = useCatalog({ ...catalogQueries.designs, featured: true, placement: 'original', showcase: true });
  const recentDesigns = useCatalog(featured.data?.products.length === 0 ? { limit: 18, placement: 'original', showcase: true } : null);
  const originals = featured.data?.products.length === 0 ? {
    ...recentDesigns,
    data: recentDesigns.data && { ...recentDesigns.data, products: mixedOriginals(recentDesigns.data.products) },
  } : featured;
  const favorites = useCatalog({ ...catalogQueries.favorites, showcase: true });
  const arrivals = useCatalog({ ...catalogQueries.arrivals, showcase: true });
  return <main id="main-content" tabIndex={-1} className="gb-home">
    <section className="gb-hero"><div className="gb-wrap gb-hero-inner">
      <div className="gb-hero-copy"><p className="gb-kicker">Independent merchandise · Kolkata</p>
        <h1>For the record.<br />For your walls.<br /><em>For you.</em></h1>
        <p>Original apparel, totes and more. Choose a design from the archive or make it your own.</p>
        <div className="gb-actions"><Link className="gb-button" to="/shop">Explore designs <ArrowUpRight size={18} aria-hidden="true" /></Link><Link className="gb-button gb-outline" to="/customise">Create your own</Link></div>
      </div>
      <div className="gb-archive-art" aria-hidden="true">
        <div className="gb-archive-grooves" />
        <div className="gb-archive-photo gb-archive-feature"><img src="/images/archive-prism.webp" alt="" fetchPriority="high" /></div>
        <div className="gb-archive-photo gb-archive-tote"><img src="/images/archive-koi.webp" alt="" decoding="async" loading="lazy" /></div>
        <div className="gb-archive-photo gb-archive-poster"><CatalogPhoto src="/images/catalog/posters/beatles-starry-night.jpg" sizes="180px" alt="" decoding="async" loading="lazy" /></div>
      </div>
    </div></section>
    <div className="gb-strip"><div className="gb-wrap"><span>Made to order</span><span>Custom options on eligible products</span><span>Prepaid after confirmation</span></div></div>
    <section className="gb-wrap gb-section gb-formats" aria-labelledby="home-formats-heading">
      <div className="gb-heading"><h2 id="home-formats-heading">Find your format.</h2><Link className="gb-text-link" to="/shop">Shop all <ArrowRight size={16} aria-hidden="true" /></Link></div>
      <div className="gb-collections">
        {collections.map(([category, name, image, type]) => <Link to={collectionPath(category, type)} data-format={name.toLowerCase()} key={name}>
          <div className="gb-collection-image"><img src={`/images/${image}`} alt="" loading="lazy" /></div>
          <span className="gb-collection-label"><strong>{name}</strong><ArrowUpRight size={17} aria-hidden="true" /></span>
        </Link>)}
        <Link to="/posters" className="gb-poster-collection">
          <div className="gb-collection-image"><CatalogPhoto src={posterCover} sizes="(min-width: 82rem) 15rem, (min-width: 58rem) 20vw, (min-width: 43rem) 33vw, 50vw" alt="" loading="lazy" /></div>
          <span className="gb-collection-label"><strong>Posters</strong><ArrowUpRight size={17} aria-hidden="true" /><small>A4 and 13&nbsp;×&nbsp;19&nbsp;in</small></span>
        </Link>
      </div>
    </section>
    {(originals.data?.products.length > 0 || originals.error || originals.loading) && <section className="gb-wrap gb-section"><div className="gb-heading"><h2>Original designs</h2><Link className="gb-text-link" to="/shop">Browse all designs <ArrowUpRight size={16} aria-hidden="true" /></Link></div><CatalogState state={originals} /></section>}
    <section className="gb-wrap gb-custom-band"><div className="gb-custom-inner"><div className="gb-workshop-photo"><img src="/images/archive-pouch.webp" loading="lazy" alt="Zip pouch printed with a Beatles-inspired design" /></div><div><p className="gb-kicker">Custom orders</p><h2>Make it yours.</h2><ol><li>Pick an eligible product.</li><li>Tell us what you’d like to make.</li><li>We’ll review it and confirm your quote.</li></ol><Link className="gb-button" to="/customise">Create your own <ArrowUpRight size={17} aria-hidden="true" /></Link></div></div></section>
    {[[favorites, 'Featured favorites'], [arrivals, 'New arrivals']].map(([state, label]) => state.data?.products.length > 0 && <section className="gb-wrap gb-section" key={label}><h2>{label}</h2><CatalogState state={state} /></section>)}
    <section className="gb-wrap gb-section gb-why"><div><p className="gb-kicker">Why Groovy Bugz?</p><h2>Art you can live with.</h2></div><div><p>We make original, music-inspired merchandise for people who want something that feels personal. Our showcase gives you a starting point for your next design.</p><Link className="gb-text-link" to="/our-story">Our story <ArrowUpRight size={16} aria-hidden="true" /></Link></div></section>
    <section className="gb-wrap gb-section gb-home-policies"><h2>Good to know</h2><FAQList /><Link className="gb-text-link" to="/faqs">Browse FAQs <ArrowUpRight size={16} aria-hidden="true" /></Link></section>
  </main>;
}

const filterNames = { category: 'Category', type: 'Product type', tag: 'Collection', color: 'Colour', quality: 'Tote quality', fabric: 'Fabric', gsm: 'Fabric weight (GSM)' };
const browseCategories = ['Tote Bags', 'Apparel', 'Posters', 'Accessories', 'Pouch Bags'];
const categoriesWithoutTypeFilter = ['Tote Bags', 'Pouch Bags'];
const legacyCategories = ['Tees', 'Crop Tops'];
const variantFilters = ['quality', 'color', 'fabric', 'gsm'];
const scopedFilters = ['tag', ...variantFilters, 'customizable'];
const shopQueryKeys = [...Object.keys(filterNames), 'minPrice', 'maxPrice', 'customizable', 'page', 'search'];
const priceLimits = [200, 500, 800, 1000, 1500];
const matchesCategory = (type, category) => !category || catalogTypes[type]?.[0] === category ||
  (category === 'Apparel' && legacyCategories.includes(catalogTypes[type]?.[0]));

function readShopFilters(query, routeCategory) {
  const params = { showcase: true, placement: 'designs', limit: 24 };
  const category = query.get('category');
  if (routeCategory || browseCategories.includes(category) || legacyCategories.includes(category)) params.category = routeCategory || category;

  const type = publicProductType(query.get('type'));
  if (posterTypes.includes(type)) params.category ||= 'Posters';
  else if (!categoriesWithoutTypeFilter.includes(params.category) && Object.hasOwn(catalogTypes, type) && matchesCategory(type, params.category)) params.type = type;

  for (const key of ['search', 'tag', ...variantFilters]) {
    const value = query.get(key)?.trim().slice(0, key === 'search' ? 100 : 60);
    if (value && !(key === 'tag' && value === 'premium')) params[key] = value;
  }
  for (const key of ['minPrice', 'maxPrice']) {
    const value = query.get(key);
    if (/^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/iu.test(value) && Number.isFinite(Number(value))) params[key] = String(Number(value));
  }
  const page = query.get('page');
  if (/^\d+$/u.test(page) && Number(page) >= 1 && Number(page) <= 100000) params.page = String(Number(page));
  if (query.get('customizable') === 'true') params.customizable = 'true';
  return params;
}

function shopSearchParams(query, params, routeCategory, page) {
  const next = new URLSearchParams(query);
  for (const key of shopQueryKeys) {
    const value = key === 'category' && routeCategory ? undefined : key === 'page' ? page : params[key];
    if (!value) next.delete(key);
    else if (next.get(key) !== value || next.getAll(key).length > 1) next.set(key, value);
  }
  return next.toString();
}

export function Shop({ category }) {
  const [query, setQuery] = useSearchParams();
  const location = useLocation();
  const navigation = useNavigationType();
  const results = useRef(null);
  const filterButton = useRef(null);
  const advancedButton = useRef(null);
  const priceFilter = useRef(null);
  const moveToResults = useRef(false);
  const restored = useRef(null);
  const params = readShopFilters(query, category);
  const search = params.search || '';
  const [searchDraft, setSearchDraft] = useState(search);
  const [facetState, setFacetState] = useState({});
  const [facetAttempt, retryFacets] = useCatalogRefresh();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const scopeKey = JSON.stringify({ category: params.category || '', type: params.type || '' });
  const currentFacets = facetState.key === scopeKey ? facetState : {};
  const facets = currentFacets.data || {};
  const verifiedScope = Boolean(facets.scope);
  const variantContext = Boolean(params.category || params.type);
  const visibleVariants = variantFilters.filter(key => variantContext || params[key]);
  const extra = ['tag', ...visibleVariants].filter(key => verifiedScope ? facets[key]?.length : params[key]);
  const canFilterCustom = Boolean(verifiedScope && facets.customizable);
  const waitingForFacets = !currentFacets.data && !currentFacets.error && scopedFilters.some(key => params[key]);
  const invalidFilters = verifiedScope ? scopedFilters.filter(key => params[key] &&
    (key === 'customizable' ? !canFilterCustom : !facets[key]?.includes(params[key]))) : [];
  for (const key of invalidFilters) delete params[key];
  if (invalidFilters.length) delete params.page;
  const catalogState = useCatalog(waitingForFacets ? null : params, true);
  const requestedPage = Number(params.page || 1);
  const totalPages = catalogState.loading ? undefined : catalogState.data?.pagination.totalPages;
  const lastPage = Math.max(1, totalPages ?? requestedPage);
  const pageOutOfRange = requestedPage > lastPage;
  const canonicalPage = pageOutOfRange ? (lastPage > 1 ? String(lastPage) : undefined) : params.page;
  const cleanQuery = shopSearchParams(query, params, category, canonicalPage);
  const state = waitingForFacets || pageOutOfRange ? { loading: true } : catalogState;
  useEffect(() => { setSearchDraft(search); }, [search]);
  useEffect(() => {
    if (cleanQuery !== query.toString()) setQuery(cleanQuery, { replace: true, state: location.state });
  }, [cleanQuery, query, setQuery, location.state]);
  useEffect(() => {
    if (state.loading) return;
    if (moveToResults.current) {
      moveToResults.current = false;
      results.current?.focus({ preventScroll: true });
      results.current?.scrollIntoView({ block: 'start' });
    } else if (restored.current !== location.key) {
      const explicitResult = location.state?.showResult;
      const position = browsePositions.get(explicitResult ? location.state.browseKey : navigation === 'POP' ? location.key : undefined);
      const resultId = explicitResult || position?.resultId;
      if (!resultId) return;
      restored.current = location.key;
      const card = document.getElementById(`design-${resultId}`);
      (card || results.current)?.focus({ preventScroll: true });
      if (card && position?.resultId === resultId) window.scrollBy(0, card.getBoundingClientRect().top - position.offset);
      else (card || results.current)?.scrollIntoView({ block: 'center' });
    }
  }, [state.loading, location.key, location.state, navigation]);
  useEffect(() => {
    const controller = new AbortController();
    const scope = JSON.parse(scopeKey);
    productAPI.getFacets(scope, controller.signal).then(data => { if (!controller.signal.aborted) setFacetState({ key: scopeKey, data }); })
      .catch(() => { if (!controller.signal.aborted) setFacetState({ key: scopeKey, error: true }); });
    return () => controller.abort();
  }, [scopeKey, facetAttempt]);
  const change = (key, value) => setQuery(old => {
    const next = new URLSearchParams(old);
    if (key !== 'page') next.delete('page');
    if (value) next.set(key, value); else next.delete(key);
    if (key === 'category' && next.get('type') && !matchesCategory(publicProductType(next.get('type')), value)) next.delete('type');
    if (key === 'category' || key === 'type') for (const scoped of scopedFilters) next.delete(scoped);
    return next;
  });
  const changePage = page => { moveToResults.current = true; change('page', page); };
  const page = state.data?.pagination.currentPage || requestedPage;
  const options = { category: browseCategories, ...facets,
    ...(params.category === 'Apparel' ? { type: apparelTypes } : {}) };
  const selectFilter = key => {
    if (key === 'type' && categoriesWithoutTypeFilter.includes(params.category)) return null;
    const groupTypes = key === 'type' && !params.category;
    const values = [...new Set([...(options[key] || []), ...(params[key] ? [params[key]] : [])])]
      .filter(value => key !== 'type' || (!posterTypes.includes(value) && matchesCategory(value, params.category) &&
        (!groupTypes || value === params.type || !categoriesWithoutTypeFilter.includes(catalogTypes[value]?.[0]))));
    if (!values.length || (key === 'category' && category)) return null;
    const all = key === 'type' ? 'All product types' : key === 'category' ? 'All categories' : 'All';
    const renderOption = value => <option value={value} key={value}>{key === 'type' ? typeNames[value] || value : key === 'tag' ? pretty(value) : value}</option>;
    return <label key={key}>{filterNames[key]}
      <select className={groupTypes ? 'gb-shop-type-groups' : undefined} aria-label={filterNames[key]} value={params[key] || ''} onChange={event => change(key, event.target.value)}>
        <option value="">{all}</option>
        {groupTypes ? browseCategories.map(group => {
          const types = group === 'Apparel' ? apparelTypes.filter(value => values.includes(value)) :
            values.filter(value => matchesCategory(value, group));
          if (!types.length) return null;
          if (categoriesWithoutTypeFilter.includes(group)) return types.map(renderOption);
          return <optgroup key={group} label={group}>{types.map(renderOption)}</optgroup>;
        }) : values.map(renderOption)}
      </select>
    </label>;
  };
  const primaryFilters = ['category', 'type'].map(selectFilter).filter(Boolean);
  const hasPrimaryFilters = primaryFilters.length > 0;
  const showExtraFilters = !hasPrimaryFilters || advancedOpen;
  const activeDetails = [...extra, 'maxPrice', 'customizable', 'minPrice'].filter(key => params[key]);
  const activeExtra = activeDetails.length;
  const activeFilters = activeExtra + Number(!category && !!params.category) + Number(!!params.type);
  const clearFilters = () => setQuery(old => shopSearchParams(old, { search }, category));
  const clearButton = activeFilters > 0 && <button type="button" className="gb-text-link gb-filter-reset" onClick={clearFilters}>Clear filters</button>;
  const total = state.data?.pagination.totalProducts;
  const posterGallery = params.category === 'Posters';
  const shownPriceLimits = [...new Set([...priceLimits, ...(params.maxPrice ? [Number(params.maxPrice)] : [])])].sort((a, b) => a - b);
  const empty = params.type === 'polo-tee' ? 'Not available yet' : posterGallery && !search && !activeExtra ? <>No posters are available in this selection. <Link to="/contact" className="gb-text-link">Ask about posters</Link></> : <>
    No designs match this selection.
    {activeFilters > 0 && <button type="button" className="gb-text-link" onClick={() => { moveToResults.current = true; clearFilters(); }}>Reset filters</button>}
    {search && <button type="button" className="gb-text-link" onClick={() => { moveToResults.current = true; change('search', ''); }}>Clear search</button>}
  </>;
  return <main id="main-content" tabIndex={-1} className={`gb-wrap gb-section gb-shop${posterGallery ? ' gb-poster-shop' : ''}`}><h1>{posterGallery ? 'Posters' : typeNames[params.type] || params.category || 'Explore designs.'}</h1>
    {posterGallery && <p className="gb-intro gb-muted">Pick a design, then choose your size.</p>}
    <form className="gb-shop-search" role="search" onSubmit={event => {
      event.preventDefault();
      const value = searchDraft.trim().slice(0, 100);
      if (value === search && !query.has('page')) return;
      moveToResults.current = true;
      setFiltersOpen(false);
      setSearchDraft(value);
      change('search', value);
    }}>
      <label className="sr-only" htmlFor="design-search">Search designs</label><input id="design-search" type="search" value={searchDraft} maxLength={100} placeholder="Search designs or artists" onChange={event => setSearchDraft(event.target.value)} />
      <button type="submit" className="gb-button" aria-label="Search"><Search size={17} aria-hidden="true" /><span className="gb-search-text">Search</span></button>
    </form>
    <div className="gb-shop-controls">
    <div className="gb-shop-toolbar">
      <h2 ref={results} tabIndex={-1} className="gb-results" aria-live={state.loading && !state.data ? 'off' : 'polite'}>{state.loading ? state.data ? 'Updating designs…' : 'Design results' : state.error ? 'Shop results unavailable' : `${total} ${total === 1 ? 'design' : 'designs'}${params.search ? ` for “${params.search}”` : ''}`}</h2>
      <button ref={filterButton} type="button" className="gb-button gb-outline gb-filter-toggle" aria-expanded={filtersOpen} aria-controls="shop-filters" onClick={() => setFiltersOpen(value => !value)}><SlidersHorizontal size={17} aria-hidden="true" /> Filters{activeFilters > 0 && ` (${activeFilters})`}</button>
    </div>
    <div className={`gb-shop-filter-panel${filtersOpen ? ' is-open' : ''}`} id="shop-filters" onKeyDown={event => {
      if (event.target.tagName === 'SELECT' && CSS.supports('selector(:open)') && event.target.matches(':open')) return;
      if (event.key === 'Escape' && filtersOpen && filterButton.current?.getClientRects().length) { setFiltersOpen(false); filterButton.current.focus(); }
    }}>
    <div className="gb-filters" role="group" aria-label="Filter designs">
      {hasPrimaryFilters && <div className="gb-filter-primary">
        {primaryFilters}
        <button ref={advancedButton} type="button" className="gb-filter-more" aria-expanded={advancedOpen} aria-controls="shop-advanced-filters" onClick={() => setAdvancedOpen(value => !value)}>{advancedOpen ? 'Fewer filters' : 'More filters'}<ChevronDown size={17} aria-hidden="true" /></button>
        {clearButton}
      </div>}
      <div className={`gb-filter-reveal${showExtraFilters ? ' is-open' : ''}`} id="shop-advanced-filters" inert={showExtraFilters ? undefined : ''}>
        <div className="gb-filter-reveal-inner"><div className={`gb-filter-options${hasPrimaryFilters ? '' : ' gb-filter-options--direct'}`}>
          {extra.map(selectFilter)}
          <label>Maximum starting price<select ref={priceFilter} value={params.maxPrice || ''} onChange={event => change('maxPrice', event.target.value)}><option value="">Any price</option>{shownPriceLimits.map(value => <option key={value} value={value}>{rupees(value)}</option>)}</select></label>
          {(canFilterCustom || params.customizable) && <label className="gb-checkbox"><input type="checkbox" checked={params.customizable === 'true'} onChange={event => change('customizable', event.target.checked ? 'true' : '')} /> Customizable only</label>}
          {!hasPrimaryFilters && clearButton}
        </div>
        {params.maxPrice && <p className="gb-filter-note">Uses the advertised minimum. Quotation-only items are excluded.</p>}
        </div>
      </div>
      {currentFacets.error && <p className="gb-filter-note" role="status">Some filter options couldn’t load. <button type="button" className="gb-text-link" onClick={retryFacets}>Retry filters</button></p>}
      {activeDetails.length > 0 && <div className="gb-filter-chips" role="group" aria-label="Applied filters">{activeDetails.map(key => {
        const label = key === 'customizable' ? 'Customizable only' : key === 'maxPrice' ? `Up to ${rupees(Number(params[key]))}` : key === 'minPrice' ? `From ${rupees(Number(params[key]))}` : key === 'tag' ? pretty(params[key]) : key === 'gsm' ? `${params[key]} GSM` : params[key];
        return <button key={key} type="button" aria-label={`Remove filter: ${label}`} onClick={() => { (advancedButton.current || priceFilter.current)?.focus(); change(key, ''); }}>{label}<X size={14} aria-hidden="true" /></button>;
      })}</div>}
    </div>
    <button type="button" className="gb-button gb-filter-done" onClick={() => { setFiltersOpen(false); results.current?.focus({ preventScroll: true }); results.current?.scrollIntoView({ block: 'start' }); }}>Show results</button>
    </div>
    </div>
    <CatalogState state={state} priority browse={{ key: location.key, path: location.pathname + location.search }} empty={empty} />
    {state.data?.pagination.totalPages > 1 && <nav className="gb-pagination" aria-label="Catalog pages"><button disabled={state.loading || page <= 1} onClick={() => changePage(page - 1)}>Previous</button><span>Page {page} of {state.data.pagination.totalPages}</span><button disabled={state.loading || page >= state.data.pagination.totalPages} onClick={() => changePage(page + 1)}>Next</button></nav>}
  </main>;
}

function FAQList() {
  return <div className="gb-faqs">
    <details><summary>Why are orders prepaid?</summary><PolicyVideo topic="prepaid" /></details>
    <details><summary>Can I customize badges?</summary><PolicyVideo topic="badges" /></details>
    <details><summary>Where can large posters be delivered?</summary><PolicyVideo topic="kolkata" /></details>
    <details><summary>What happens after I send a request?</summary><PolicyVideo topic="ordering" /></details>
    <details><summary>Will my item look exactly like the showcase photo?</summary><p>Every product is made to order. Custom items can vary slightly, and colours may look different depending on your screen.</p></details>
  </div>;
}
export function FAQs() { return <main id="main-content" className="gb-wrap gb-section"><h1>FAQs</h1><FAQList /></main>; }
export function StoreFooter() { return <footer className="gb-footer"><div className="gb-wrap"><Link className="gb-brand" to="/">Groovy Bugz</Link><p>Original artwork. Made to order.</p><nav aria-label="Footer"><Link to="/our-story">Our Story</Link><Link to="/faqs">FAQs</Link><Link to="/contact">Contact</Link><a href="https://www.instagram.com/groovy.bugz/" target="_blank" rel="noreferrer">Instagram</a></nav></div></footer>; }
