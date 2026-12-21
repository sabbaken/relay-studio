import { Button } from './components/ui/button';
import { useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import type { StudioAsset, StudioBanner, StudioDraft, StudioProduct } from '@relay/contracts';
import { ApiError, mediaUrl, request } from './api';
import { BannerEditor, templateNames } from './banner-editor';
import './style.css';

type Page = 'Banners' | 'Products' | 'Images';
const blankProduct = { id: '', name: '', url: '' };
const sessionKey = 'relay-studio-session';

function Login({ signedIn }: { signedIn: (token: string) => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const session = await request<{ token: string }>('session', '', 'POST', { password });
      signedIn(session.token);
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return <main className="login">
    <form className="panel fields" onSubmit={(event) => void submit(event)}>
      <Brand />
      <h1>Sign in</h1>
      <label>Studio password<input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <Button variant="default" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</Button>
    </form>
  </main>;
}

function Brand() {
  return <span className="brand"><svg aria-hidden="true" width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M3 8h16l-4-4m6 12H5l4 4M19 8l-4 4M5 16l4-4" /></svg>Relay Studio</span>;
}

function Studio({ token, signedOut }: { token: string; signedOut: () => void }) {
  const [page, setPage] = useState<Page>('Banners');
  const [editor, setEditor] = useState<{ key: string; banner: StudioBanner | null } | null>(null);
  const [products, setProducts] = useState<StudioProduct[]>([]);
  const [banners, setBanners] = useState<StudioBanner[]>([]);
  const [assets, setAssets] = useState<StudioAsset[]>([]);
  const [productForm, setProductForm] = useState<{ product: StudioProduct; existing: boolean } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  async function api<T>(path: string, method?: string, body?: unknown) {
    try {
      return await request<T>(path, token, method, body);
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 401) signedOut();
      throw reason;
    }
  }

  async function refresh() {
    const [nextProducts, nextBanners, nextAssets] = await Promise.all([
      api<StudioProduct[]>('products'), api<StudioBanner[]>('banners'), api<StudioAsset[]>('assets'),
    ]);
    setProducts(nextProducts);
    setBanners(nextBanners);
    setAssets(nextAssets);
  }

  useEffect(() => {
    void refresh().catch((reason: Error) => setError(reason.message)).finally(() => setLoading(false));
  }, [token]);

  async function action(run: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await run();
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function go(next: Page) {
    setPage(next);
    setEditor(null);
    setProductForm(null);
    setError('');
  }

  async function upload(file: File) {
    const data = new FormData();
    data.append('file', file);
    const asset = await api<StudioAsset>('assets', 'POST', data);
    setAssets((current) => [...current, asset].sort((a, b) => a.name.localeCompare(b.name)));
    return asset;
  }

  async function saveBanner(value: StudioDraft, publish: boolean) {
    const id = editor?.banner?.id;
    const path = id ? `banners/${encodeURIComponent(id)}` : 'banners';
    const result = await api<StudioBanner>(publish ? `${path}/publish` : path, publish || !id ? 'POST' : 'PUT', value);
    setBanners((current) => id ? current.map((item) => item.id === id ? result : item) : [...current, result]);
    setEditor((current) => current?.key === editor?.key && current ? { ...current, banner: result } : current);
    return result;
  }

  async function translateBanner(id: string, locale?: StudioDraft['draft']['sourceLocale']) {
    const result = await api<StudioBanner>(`banners/${encodeURIComponent(id)}/translations`, 'POST', { locale });
    setBanners((current) => current.map((item) => item.id === id ? result : item));
    setEditor((current) => current?.banner?.id === id ? { ...current, banner: result } : current);
    return result;
  }

  return <div className="studio">
    <aside className="sidebar">
      <Brand />
      <nav aria-label="Studio">
        {(['Banners', 'Products', 'Images'] as const).map((item) => <Button key={item} aria-current={page === item ? 'page' : undefined} onClick={() => go(item)}>{item}</Button>)}
      </nav>
      <Button className="sign-out" onClick={() => void action(async () => {
        await api('session', 'DELETE');
        signedOut();
      })}>Sign out</Button>
    </aside>
    <main className="workspace">
      {error && <p className="error" role="alert">{error}</p>}
      {loading ? <p role="status">Loading Studio…</p> : <>
        {editor && <BannerEditor key={editor.key} banner={editor.banner} products={products} assets={assets} upload={upload} save={saveBanner} translate={translateBanner} back={() => go('Banners')} />}
        {!editor && page === 'Banners' && <>
          <header className="page-heading"><div><h1>Banners</h1><p>Manage creative across your products.</p></div>
            <Button variant="default" disabled={!products.length} onClick={() => setEditor({ key: 'new', banner: null })}>New banner</Button>
          </header>
          {banners.length ? <div className="panel table-wrap"><table>
            <thead><tr><th>Banner</th><th>Format</th><th>Status</th><th>Impressions</th><th>Clicks</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{banners.map((banner) => <tr key={banner.id}>
              <td><strong>{banner.draft.translations[banner.draft.sourceLocale]?.title || products.find(({ id }) => id === banner.targetProductId)?.name || banner.targetProductId}</strong><small>{templateNames[banner.draft.template]}</small></td>
              <td className="capitalize">{banner.format}</td>
              <td><span className={banner.published ? 'status live' : 'status'}>{banner.published ? 'Published' : 'Draft'}</span></td>
              <td>{banner.impressions.toLocaleString()}</td>
              <td>{banner.clicks.toLocaleString()}</td>
              <td><Button onClick={() => setEditor({ key: banner.id, banner })}>Edit</Button></td>
            </tr>)}</tbody>
          </table></div> : <div className="panel empty">{products.length ? 'Create your first banner.' : <Button onClick={() => go('Products')}>Register your first product</Button>}</div>}
        </>}
        {page === 'Products' && <>
          <header className="page-heading"><div><h1>Products</h1><p>Manage the products you promote.</p></div>
            <Button variant="default" onClick={() => setProductForm({ product: blankProduct, existing: false })}>New product</Button>
          </header>
          {productForm && <form className="panel fields product-form" onSubmit={(event) => {
            event.preventDefault();
            void action(async () => {
              const { existing, product } = productForm;
              const saved = await api<StudioProduct>(existing ? `products/${encodeURIComponent(product.id)}` : 'products', existing ? 'PUT' : 'POST', product);
              setProducts((current) => [...current.filter(({ id }) => id !== saved.id), saved].sort((a, b) => a.name.localeCompare(b.name)));
              setProductForm(null);
            });
          }}>
            <h2>{productForm.existing ? 'Edit product' : 'Register product'}</h2>
            {([['id', 'Product ID'], ['name', 'Name'], ['url', 'Product URL']] as const).map(([field, label]) => <label key={field}>{label}
              <input required type={field === 'url' ? 'url' : 'text'} disabled={field === 'id' && productForm.existing} value={productForm.product[field]} onChange={(event) => setProductForm({
                ...productForm, product: { ...productForm.product, [field]: event.target.value },
              })} />
            </label>)}
            <div className="actions"><Button type="button" onClick={() => setProductForm(null)}>Cancel</Button><Button variant="default" disabled={busy}>Save product</Button></div>
          </form>}
          {products.length ? <div className="panel table-wrap"><table><thead><tr><th>Product</th><th>URL</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{products.map((product) => <tr key={product.id}>
              <td><strong>{product.name}</strong><small>{product.id}</small></td><td className="url">{product.url}</td>
              <td><div className="actions">
                <Button onClick={() => setProductForm({ product, existing: true })}>Edit</Button>
                <Button disabled={busy} onClick={() => {
                  if (!window.confirm(`Delete ${product.name}?`)) return;
                  void action(async () => {
                    await api(`products/${encodeURIComponent(product.id)}`, 'DELETE');
                    setProducts((current) => current.filter(({ id }) => id !== product.id));
                    if (productForm?.product.id === product.id) setProductForm(null);
                  });
                }}>Delete</Button>
              </div></td>
            </tr>)}</tbody></table></div> : <div className="panel empty">No products registered.</div>}
        </>}
        {page === 'Images' && <>
          <header className="page-heading"><div><h1>Images</h1><p>Reuse logos and creative across banners.</p></div>
            <label className="button primary">Upload image<input type="file" className="sr-only" disabled={busy} accept="image/png,image/jpeg,image/webp,image/gif" onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void action(async () => { await upload(file); });
            }} /></label>
          </header>
          {assets.length ? <div className="asset-grid">{assets.map((asset) => <article className="panel asset" key={asset.id}>
            <img src={mediaUrl(asset.id)} alt="" /><span>{asset.name}</span>
            <Button disabled={busy} onClick={() => {
              if (!window.confirm(`Delete ${asset.name}?`)) return;
              void action(async () => {
                await api(`assets/${asset.id}`, 'DELETE');
                setAssets((current) => current.filter(({ id }) => id !== asset.id));
              });
            }}>Delete</Button>
          </article>)}</div> : <div className="panel empty">No images uploaded yet.</div>}
        </>}
      </>}
    </main>
  </div>;
}

function App() {
  const [token, setToken] = useState(() => sessionStorage.getItem(sessionKey) ?? '');
  return token ? <Studio token={token} signedOut={() => {
    sessionStorage.removeItem(sessionKey);
    setToken('');
  }} /> : <Login signedIn={(value) => {
    sessionStorage.setItem(sessionKey, value);
    setToken(value);
  }} />;
}

createRoot(document.getElementById('root')!).render(<App />);
