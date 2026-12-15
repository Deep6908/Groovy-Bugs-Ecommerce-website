import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ImagePlus, PackageOpen, RefreshCw } from 'lucide-react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAccount } from '../context/AccountContext';
import { useCart } from '../context/CartContext';
import { errorMessage, getGuestSession, productAPI, referenceAPI } from '../services/api';
import { canCustomize, catalogPath, catalogTitle, choicePrice, itemPrice, optionLabel, resolveVariantChoices } from '../services/catalogDisplay';
import { catalogTypes, posterTypes } from '../../shared/catalogTypes';
import { useCatalog, useCatalogRefresh } from './Storefront';
import PolicyVideo from './PolicyVideo';
import LoadingStatus, { VinylLoading } from './GrooveBug';
import { FormSkeleton, ProductSkeleton } from './LoadingSkeletons';
import CatalogPhoto from './CatalogPhoto';

const acceptableImages = ['image/jpeg', 'image/png', 'image/webp'];
const posterSize = product => product.productType === 'large-poster' ? '13 × 19 in' : 'A4';
const posterDelivery = product => product.productType === 'large-poster' || product.deliveryRule === 'kolkata' ? 'Kolkata delivery only' : 'Delivery across India';
const productNotes = {
  tote: 'Regular cotton is the budget option. Premium cotton totes have a better base and handles.',
  'polo-tee': 'Starting prices depend on the fabric and GSM you choose. We confirm the final price before payment.',
  pouch: 'We confirm the price based on the design you choose.',
  'metal-keychain': 'Metal finish with a stainless steel chain. You can also wear it as a necklace.',
  'wooden-keychain': 'Premium wooden finish.',
  'engraved-bottle': 'A wooden bottle for custom engraved artwork, starting with band logos and artwork.',
};
function ProductGallery({ product }) {
  const images = [{ src: product.image, alt: product.imageAlt || product.name }, ...(product.gallery || []), ...(product.images || []).map(src => ({ src, alt: product.name }))]
    .filter((asset, index, all) => asset.src && all.findIndex(other => other.src === asset.src) === index);
  const [index, setIndex] = useState(0);
  const [imageStatus, setImageStatus] = useState({});
  const image = images[index];
  const status = image && imageStatus[image.src];
  const pending = image && !status;
  const showsBlackTote = product.productType === 'tote' && /^black\b/iu.test(image?.alt || '') && status !== 'error';
  return <div className={`gb-gallery${product.category === 'Posters' ? ' gb-poster-artwork' : ''}`}><div className={`gb-gallery-main${pending ? ' gb-skeleton-photo' : ''}`}>
    {image && status !== 'error' ? <CatalogPhoto key={image.src} src={image.src} sizes="(max-width: 688px) calc(100vw - 32px), (max-width: 1280px) 46vw, 600px" alt={image.alt} decoding="async" data-pending={pending || undefined}
      onLoad={() => setImageStatus(previous => ({ ...previous, [image.src]: 'ready' }))}
      onError={() => setImageStatus(previous => ({ ...previous, [image.src]: 'error' }))} /> : <p>Photo unavailable</p>}
  </div>{showsBlackTote && <p className="gb-photo-caption gb-muted">Shown in black.</p>}{images.length > 1 && <div className="gb-thumbs" aria-label="Product gallery">{images.map((asset, i) => <button type="button" aria-label={'Show image ' + (i + 1)} aria-pressed={index === i} key={asset.src} onClick={() => setIndex(i)}><CatalogPhoto src={asset.src} sizes="64px" alt="" loading="lazy" /></button>)}</div>}</div>;
}

function References({ files, setFiles, saved, setSaved, busy }) {
  const [status, setStatus] = useState('loading');
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    referenceAPI.capabilities(controller.signal).then(data => { if (!controller.signal.aborted) setStatus(data.enabled ? 'ready' : 'unavailable'); })
      .catch(() => { if (!controller.signal.aborted) setStatus('error'); });
    return () => controller.abort();
  }, [attempt]);
  function choose(event) {
    const next = Array.from(event.target.files || []); event.target.value = '';
    if (saved.length + files.length + next.length > 3 || next.some(file => !acceptableImages.includes(file.type) || file.size > 2097152)) {
      setError('Choose up to three JPEG, PNG or WebP images, each no larger than 2 MB.'); return;
    }
    setError(''); setFiles([...files, ...next]);
  }
  return <div className="gb-references">
  {saved.map((id, index) => <div className="gb-file" key={id}><span>Saved reference {index + 1}</span><button type="button" disabled={busy} onClick={() => setSaved(saved.filter(value => value !== id))}>Remove</button></div>)}
  {status === 'loading' && <LoadingStatus>Checking image upload availability…</LoadingStatus>}
  {status === 'error' && <div className="gb-error" role="alert">We couldn’t check image uploads. You can continue with a written brief. <button type="button" className="gb-text-link" onClick={() => { setStatus('loading'); setAttempt(value => value + 1); }}>Retry upload check</button></div>}
  {status === 'unavailable' && <p className="gb-muted">Reference uploads are currently unavailable. You can continue with a written brief.</p>}
  {status === 'ready' && <><label><ImagePlus size={17} aria-hidden="true" /> Reference images (optional)
    <input type="file" accept={acceptableImages.join(',')} multiple onChange={choose} disabled={busy || saved.length + files.length >= 3} />
  </label><p className="gb-muted">JPEG, PNG or WebP. Up to 3 per request, 2 MB each. Staff can view them for up to 30 days.</p></>}
  {error && <p role="alert">{error}</p>}
  {files.map((file, index) => <div className="gb-file" key={index}><span>{file.name}</span><button type="button" disabled={busy} onClick={() => setFiles(files.filter((_, i) => i !== index))}>Remove</button></div>)}</div>;
}

export function ProductConfigurator({ product: initialProduct, startCustom = false, onCustom, editItem, focusBrief = true, gallery, checkStock, checkingStock, stockError }) {
  const account = useAccount();
  const cart = useCart();
  const navigate = useNavigate();
  const [posterId, setPosterId] = useState(initialProduct._id);
  const posterFormats = initialProduct.posterFormats || [];
  const product = posterFormats.find(format => format._id === posterId) || initialProduct;
  const choosePoster = posterFormats.length > 1;
  const [size, setSize] = useState(editItem?.options?.size || product.sizes?.[0]?.size || (product.category === 'Tees' ? 'S' : product.category === 'Posters' ? 'A5' : ''));
  const [fit, setFit] = useState(editItem?.options?.fit || 'Regular Fit');
  const [selections, setSelections] = useState(() => editItem?.options || {});
  const [combination, setCombination] = useState(editItem?.variantId || '');
  const [quantity, setQuantity] = useState(editItem?.quantity || 1);
  const [customization, setCustomization] = useState(editItem?.customization || '');
  const [printText, setPrintText] = useState(editItem?.printText || '');
  const [preferredColor, setPreferredColor] = useState(editItem?.preferredColor || '');
  const [savedReferences, setSavedReferences] = useState(editItem?.references || []);
  const [files, setFiles] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [upload, setUpload] = useState(null);
  const activeUpload = useRef(null);
  const uploaded = useRef(new Map());
  const customHeading = useRef(null);
  const selectionPanel = useRef(null);
  useEffect(() => () => activeUpload.current?.abort(), []);
  useEffect(() => { if (startCustom && focusBrief && !editItem) customHeading.current?.focus(); }, [startCustom, editItem, focusBrief]);
  const variants = product.variants || [];
  const availableWeights = new Set(variants.map(choice => String(choice.gsm)));
  const { groups, fixed, chosen, matches, pending, variant } = resolveVariantChoices(variants, selections, combination);
  const needChoice = variants.length > 0 && !variant;
  const legacySizes = product.sizes?.length ? product.sizes.map(option => option.size) : product.category === 'Tees' ? ['S', 'M', 'L', 'XL', 'XXL'] : product.category === 'Posters' ? ['A5', 'A4', 'A3'] : [];
  const custom = (startCustom || product.designKind === 'custom-base') && canCustomize(product);
  const outOfStock = !product.inStock && !product.upcoming;
  const orderingUnavailable = product.upcoming || outOfStock || (startCustom && !custom);
  const availablePoster = posterFormats.find(format => format.inStock && !format.upcoming && (!startCustom || canCustomize(format)));
  const restricted = product.productType === 'large-poster' || product.deliveryRule === 'kolkata';
  const legacyPrice = product.sizes?.find(choice => choice.size === size)?.price;
  const legacyPriceKnown = fit !== 'Oversized Fit' && (!size || Number.isFinite(legacyPrice));
  const price = product.productType ? choicePrice(product, variant) : { price: legacyPriceKnown && Number.isFinite(legacyPrice) ? legacyPrice : product.price, priceType: legacyPriceKnown ? product.priceType : 'starting', priceMax: product.priceMax };

  function changeGroup(key, value) {
    const next = resolveVariantChoices(variants, { ...chosen, [key]: value }, '');
    setSelections(next.chosen);
    setCombination('');
  }

  async function add(event) {
    event.preventDefault();
    if (activeUpload.current || cart.loading || needChoice || orderingUnavailable || checkingStock) return;
    setError('');
    if (custom && !customization.trim() && !printText.trim() && !files.length && !savedReferences.length) {
      setError('Describe your idea, enter the text to print or add a reference image.'); return;
    }
    const controller = new AbortController();
    activeUpload.current = controller;
    setBusy(true);
    let uploadPending = files.length > 0;
    try {
      const references = [...savedReferences];
      const guest = files.length && !account.user ? await getGuestSession() : null;
      for (const [index, file] of files.entries()) {
        if (controller.signal.aborted) return;
        let id = uploaded.current.get(file);
        if (!id) {
          const label = `Uploading reference ${index + 1} of ${files.length}…`;
          setUpload({ label });
          const result = await referenceAPI.upload(file, guest, controller.signal, progress => {
            if (!controller.signal.aborted && progress.total) setUpload({ label, fraction: Math.min(progress.loaded / progress.total, 1) });
          });
          if (!/^[a-f0-9]{32}$/u.test(result?.id || '')) throw new Error('Upload unacknowledged');
          id = result.id;
          uploaded.current.set(file, id);
        }
        references.push(id);
      }
      if (controller.signal.aborted) return;
      uploadPending = false;
      setUpload(null);
      const selection = { ...product, ...price, variantId: variant?.key || '', options: product.productType ? variant || {} : { size, fit: product.category === 'Tees' ? fit : '' },
        customization: custom ? customization.trim() : '', printText: custom ? printText.trim() : '', preferredColor: custom ? preferredColor.trim() : '', references,
        deliveryRule: restricted ? 'kolkata' : product.deliveryRule, mode: custom ? 'custom' : 'original' };
      if (editItem) await cart.editSelection(editItem, selection, quantity);
      else await cart.addToCart(selection, quantity);
      if (editItem && !controller.signal.aborted) navigate('/cart', { replace: true, state: { focusCart: true } });
    } catch (failure) {
      if (!controller.signal.aborted) setError(uploadPending ? `A reference upload didn’t finish. ${errorMessage(failure)} Try again or remove the file.` : `${failure.response || failure.code ? errorMessage(failure) : failure.message} Your selections are still here. Try again.`);
    }
    finally {
      if (activeUpload.current === controller) activeUpload.current = null;
      if (!controller.signal.aborted) { setUpload(null); setBusy(false); }
    }
  }
  return <div className="gb-config">
    <div className="gb-config-price"><p className="gb-price" aria-live={choosePoster ? 'polite' : undefined}>{product.upcoming ? 'Estimated · ' : ''}{itemPrice(price)}</p>
      {gallery && !orderingUnavailable && !custom && <button type="button" className="gb-text-link gb-option-shortcut" aria-label="Choose options" onClick={() => { selectionPanel.current?.focus({ preventScroll: true }); selectionPanel.current?.scrollIntoView({ block: 'start' }); }}>Options <ArrowRight size={15} aria-hidden="true" /></button>}
      <p className="gb-muted">{choosePoster ? `${posterSize(product)} · ${posterDelivery(product)}. ` : product.productType === 'a4-poster' ? 'Delivery across India. ' : ''}Shipping charges are extra.</p>
    </div>
    {gallery}
    <div className="gb-config-details" id="product-selection" ref={selectionPanel} tabIndex={-1}>
    {custom && <p className="gb-muted">We’ll review your design and confirm the final quote.</p>}
    {choosePoster && <fieldset className="gb-option-group" disabled={busy}><legend>Poster size</legend><div className="gb-option-list gb-poster-formats">
      {posterFormats.map(format => <label key={format._id}>
        <input type="radio" name="poster-format" checked={format._id === product._id}
          onChange={() => { setPosterId(format._id); setSelections({}); setCombination(''); setError(''); }} />
        <span><strong>{posterSize(format)}</strong><small>{posterDelivery(format)}</small>
          {!format.inStock && <small className="gb-format-stock">{format.upcoming ? 'Coming soon' : 'Out of stock'}</small>}
        </span>
      </label>)}
    </div></fieldset>}
    {restricted && (choosePoster ? <details className="gb-product-notes"><summary>Why Kolkata delivery only?</summary><PolicyVideo topic="kolkata" /></details> : <aside className="gb-callout"><strong>Kolkata delivery only</strong><PolicyVideo topic="kolkata" /></aside>)}
    {product.productType === 'badge' && <aside className="gb-callout"><strong>Released designs only</strong><PolicyVideo topic="badges" /></aside>}
    {stockError && <p className="gb-error" role="alert">{stockError}</p>}
    {outOfStock ? <section className="gb-stock-panel" aria-labelledby="stock-heading">
      <header><PackageOpen size={20} aria-hidden="true" /><h2 id="stock-heading">Out of stock</h2></header>
      <p>{choosePoster ? 'We’re working to restock this size.' : 'We’re working to bring this item back.'} {availablePoster && `${posterSize(availablePoster)} is available now.`}</p>
      <div className="gb-stock-actions">
        {checkStock && <button type="button" className="gb-button gb-outline" disabled={checkingStock} onClick={checkStock}><RefreshCw size={16} aria-hidden="true" />{checkingStock ? 'Checking stock…' : 'Check stock again'}</button>}
        <Link className="gb-text-link" to={posterTypes.includes(product.productType) ? '/posters' : '/shop'}>Browse more designs <ArrowRight size={16} aria-hidden="true" /></Link>
      </div>
    </section> : orderingUnavailable ? <p className="gb-callout">{product.upcoming ? 'Coming soon. Requests are currently closed.' : 'This selection is unavailable for customization.'}</p> :
    <form onSubmit={add} className="gb-product-form">
      <fieldset disabled={busy}>
        {!choosePoster && optionLabel(fixed) && <p className="gb-muted gb-fixed-options">{optionLabel(fixed)}</p>}
        {groups.map(group => group.values.length <= 6 && group.key !== 'quality' ? <fieldset key={group.key} className="gb-option-group" disabled={group.waiting}><legend>{group.label}</legend><div className="gb-option-list">
          {group.values.map(value => <label key={value}><input type="radio" name={`option-${group.key}`} checked={group.value === value} required value={value} onChange={() => changeGroup(group.key, value)} /><span>{value}{group.key === 'gsm' ? ' GSM' : ''}</span></label>)}
        </div></fieldset> : <label key={group.key}>{group.label}<select disabled={group.waiting} required value={group.value} onChange={event => changeGroup(group.key, event.target.value)}>
          <option value="">Choose {group.label.toLowerCase()}</option>{group.values.map(value => <option value={value} key={value}>{value}</option>)}
        </select></label>)}
        {!pending && matches.length > 1 && <label>Available options<select required value={variant?.key || ''} onChange={event => setCombination(event.target.value)}>
          <option value="">Choose a combination</option>{matches.map(choice => <option key={choice.key} value={choice.key}>{optionLabel(choice)} — {itemPrice(choicePrice(product, choice))}</option>)}
        </select></label>}
        {!product.productType && legacySizes.length > 0 && <label>Size<select aria-label="Size" value={size} onChange={event => setSize(event.target.value)}>{legacySizes.map(value => <option key={value}>{value}</option>)}</select></label>}
        {!product.productType && product.category === 'Tees' && <label>Fit<select aria-label="Fit" value={fit} onChange={event => setFit(event.target.value)}><option>Regular Fit</option><option>Oversized Fit</option></select></label>}
        <label>Quantity<input type="number" min="1" max="50" required value={quantity} onChange={event => setQuantity(event.target.value === '' ? '' : Number(event.target.value))} /></label>
        {custom && <div className="gb-custom-fields" id="custom-details">
          <h2 ref={customHeading} tabIndex={-1}>Your design brief</h2>
          <label>Describe your idea or requested changes<textarea maxLength={500} rows={4} value={customization} onChange={event => setCustomization(event.target.value)} /></label>
          <label>Preferred colour (optional)<input maxLength={80} value={preferredColor} onChange={event => setPreferredColor(event.target.value)} /></label>
          <label>Text to print (optional)<input maxLength={160} value={printText} onChange={event => setPrintText(event.target.value)} /></label>
          <References files={files} setFiles={setFiles} saved={savedReferences} setSaved={setSavedReferences} busy={busy} />
        </div>}
      </fieldset>
      {error && <p className="gb-error" role="alert">{error}</p>}
      {cart.error && <p role="alert">{cart.error}</p>}
      {upload && <div><LoadingStatus>{upload.label}</LoadingStatus><progress className="gb-upload-progress" aria-label="Reference transfer" max={1} value={upload.fraction} /></div>}
      {needChoice && <p id="gb-selection-needed" className="gb-muted">{pending ? `Choose ${groups.find(group => !group.value).label.toLowerCase()} to continue.` : 'Choose an available combination to continue.'}</p>}
      {cart.loading && !cart.error && <p className="gb-muted" role="status">Getting your request cart ready…</p>}
      <div className="gb-actions gb-selection-actions"><button type="submit" className="gb-button" aria-describedby={needChoice ? 'gb-selection-needed' : undefined} disabled={busy || cart.loading || needChoice || checkingStock}>{upload ? 'Uploading…' : busy ? 'Saving selection…' : editItem ? 'Save changes' : 'Add to cart'} <ArrowRight size={17} aria-hidden="true" /></button>
        {canCustomize(product) && !custom && onCustom && <button type="button" className="gb-button gb-outline" onClick={onCustom}>Customize this design</button>}</div>
    </form>}
    <details className="gb-product-notes"><summary>Product and ordering details</summary>
      {product.material && <p><b>Material</b> · {product.material}</p>}
      {productNotes[product.productType] && <p>{productNotes[product.productType]}</p>}
      {product.productType === 'oversized-tee' && (availableWeights.has('180') || availableWeights.has('220')) && <p>{[availableWeights.has('180') && '180 GSM is a lighter option for everyday wear.', availableWeights.has('220') && '220 GSM is thicker and warmer.'].filter(Boolean).join(' ')}</p>}
      <p className="gb-muted">Made to order. Slight variations in finish and screen colours are possible. Production begins after confirmation and prepayment.</p>
    </details>
    </div>
  </div>;
}

export default function ProductDetails() {
  const { id } = useParams();
  const [query, setQuery] = useSearchParams();
  const location = useLocation();
  const cart = useCart();
  const { identity } = useAccount();
  const [attempt, checkStock] = useCatalogRefresh();
  const [state, setState] = useState({});
  const [editSnapshot, setEditSnapshot] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    setState(previous => previous.id === id && previous.product ? { id, product: previous.product, checkingStock: true } : { id, loading: true });
    productAPI.getById(id, controller.signal).then(product => { if (!controller.signal.aborted) setState({ id, product }); })
      .catch(error => {
        if (controller.signal.aborted) return;
        const missing = error.response?.status === 404;
        setState(previous => previous.id === id && previous.product && !missing
          ? { id, product: previous.product, stockError: 'Stock could not be refreshed. Please try again.' }
          : { id, error: errorMessage(error), missing });
      });
    return () => controller.abort();
  }, [id, attempt]);
  const editing = typeof location.state?.editSelection === 'string';
  const canEdit = editing && location.state.identity === identity && state.id === id;
  const liveItem = canEdit ? cart.cart.find(item => item.cartId === location.state.editSelection && item.product === state.product?._id) : undefined;
  const editItem = canEdit && editSnapshot?.key === location.key ? editSnapshot.item : undefined;
  useEffect(() => {
    if (liveItem && !editItem) setEditSnapshot({ key: location.key, item: liveItem });
  }, [liveItem, editItem, location.key]);
  const custom = editing ? editItem?.mode === 'custom' : query.get('customize') === 'true';
  const returnTo = location.state?.returnTo;
  const browsePath = typeof returnTo === 'string' && returnTo.startsWith('/') && !returnTo.startsWith('//') ? returnTo : '/shop';
  return <main id="main-content" tabIndex={-1} className="gb-wrap gb-section gb-product-page">
    <Link to={editing ? '/cart' : browsePath} state={editing ? undefined : { showResult: location.state?.resultId, browseKey: location.state?.browseKey }} className="gb-text-link"><ArrowLeft size={16} aria-hidden="true" /> {editing ? 'Back to cart' : 'Back to designs'}</Link>
    {(state.id !== id || state.loading) ? <ProductSkeleton /> : state.error ? <div className="gb-empty" role="alert">{state.missing ? 'This product is unavailable.' : state.error}{!state.missing && <button className="gb-text-link" onClick={checkStock}>Retry product</button>}</div> :
      <div className="gb-product-layout gb-product-ready">
        <header className="gb-product-title"><p className="gb-kicker">{editing ? 'Edit request selection' : state.product.posterFormats?.length > 1 ? 'Posters' : catalogTypes[state.product.productType]?.[1] || state.product.category}</p><h1>{catalogTitle(state.product)}</h1></header>
        {editing && !editItem ? <><ProductGallery product={state.product} key={id} /><div className="gb-selection-state">{(liveItem || cart.loading) && !cart.error ? <LoadingStatus>Loading your selection…</LoadingStatus> :
          <div className="gb-empty" role="alert">{cart.error || 'This selection is no longer in your request cart.'}</div>}</div></> :
          <ProductConfigurator key={id + ':' + identity + ':' + (editItem?.cartId || '')} product={state.product} startCustom={custom} editItem={editItem}
            checkStock={checkStock} checkingStock={state.checkingStock} stockError={state.stockError}
            gallery={<ProductGallery product={state.product} key={id} />}
            onCustom={editing ? undefined : () => setQuery({ customize: 'true' }, { state: location.state })} />}
        <div className="gb-product-summary">{state.product.designKind === 'showcase' && <p className="gb-muted">An example of our previous work.</p>}
          <p className="gb-product-description">{state.product.description}</p></div>
      </div>}
  </main>;
}

export function Customize() {
  const { identity } = useAccount();
  const bases = useCatalog({ placement: 'custom', limit: 100 });
  const useExisting = bases.data?.products.length === 0;
  const existing = useCatalog(useExisting ? { placement: 'designs', customizable: 'true', limit: 100 } : null);
  const state = useExisting ? existing : bases;
  const available = (state.data?.products || []).filter(canCustomize);
  const [type, setType] = useState('');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(8);
  const [selected, setSelected] = useState('');
  const navigate = useNavigate();
  const selectionHeading = useRef(null);
  const product = available.find(choice => choice._id === selected);
  const choiceType = choice => posterTypes.includes(choice.productType) ? 'Posters' : choice.productType || choice.category;
  const types = [...new Map(available.map(choice => [choiceType(choice), catalogTypes[choiceType(choice)]?.[1] || choice.category]))];
  const matches = type ? available.filter(choice => choiceType(choice) === type && catalogTitle(choice, true).toLowerCase().includes(search.trim().toLowerCase())) : [];
  useEffect(() => { if (selected) selectionHeading.current?.focus(); }, [selected]);
  return <main id="main-content" tabIndex={-1} className="gb-wrap gb-section"><p className="gb-kicker">Custom orders</p><h1>Create your own.</h1><p className="gb-intro">Choose a product, add your idea, and send it to us for review and a quote.</p>
    {state.loading ? <div className="gb-create gb-loading-panel"><VinylLoading>Loading customizable designs…</VinylLoading><FormSkeleton fields={1} hasAction={false} /></div> : state.error ? <div role="alert">{state.error} <button className="gb-text-link" onClick={state.retry}>Retry catalog</button></div> :
      available.length ? <div className="gb-create">
        {product ? <>
          <div className="gb-heading"><h2 ref={selectionHeading} tabIndex={-1}>{catalogTitle(product, true)}</h2><button type="button" className="gb-text-link" onClick={() => setSelected('')}>Change product</button></div>
          <ProductConfigurator key={identity + ':' + product._id} product={product} startCustom focusBrief={false} />
        </> : <>
          {useExisting && <p className="gb-muted">Use a published design as a starting point and tell us what you’d like to change.</p>}
          <label>Product type<select value={type} onChange={event => { setType(event.target.value); setSearch(''); setLimit(8); }}><option value="">Choose a product type</option>{types.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
          {type && <>
            <label>Find a design<input type="search" value={search} onChange={event => { setSearch(event.target.value); setLimit(8); }} /></label>
            {matches.length ? <ul className="gb-design-choices">{matches.slice(0, limit).map(choice => <li key={choice._id}><button type="button" onClick={() => {
              if (posterTypes.includes(choice.productType)) navigate(`${catalogPath(choice)}?customize=true`, { state: { returnTo: '/customise' } });
              else setSelected(choice._id);
            }}>
              {choice.image && <CatalogPhoto src={choice.image} sizes="48px" alt="" width="48" height="48" loading="lazy" />}{catalogTitle(choice, !posterTypes.includes(choice.productType))}<ArrowRight size={16} aria-hidden="true" />
            </button></li>)}</ul> : <p role="status">No matching designs. Try another name.</p>}
            {matches.length > limit && <button className="gb-text-link" type="button" onClick={() => setLimit(value => value + 8)}>Show more designs</button>}
          </>}
        </>}
      </div> :
        <div className="gb-empty"><p>No products are open for custom requests yet.</p><Link className="gb-text-link" to="/shop">Explore original designs</Link> <Link className="gb-text-link" to="/contact">Contact us about an idea</Link></div>}
  </main>;
}
