import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from './components/ui/alert-dialog';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './components/ui/dialog';
import { Copy, ImageIcon, LogOut, Megaphone, Package, Pencil, Plus, Replace, Upload } from 'lucide-react';
import { Badge } from './components/ui/badge';
import { Input } from './components/ui/input';
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarInset, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, useSidebar } from './components/ui/sidebar';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './components/ui/table';
import { DeleteIconAction, EditableTableRow, EmptyState, ResetAnalyticsAction, StudioHeader, StudioSelect } from './components/studio-ui';
import { Button } from './components/ui/button';
import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import toast, { Toaster } from 'react-hot-toast';
import { createBrowserRouter, Link, Navigate, matchRoutes, RouterProvider, useBlocker, useLocation, useNavigate, type Location } from 'react-router';
import type { StudioAsset, StudioBanner, StudioDraft, StudioProduct } from '@relay/contracts';
import { ApiError, mediaUrl, request } from './api';
import { BannerEditor } from './banner-editor';
import './style.css';

type Page = 'Banners' | 'Products' | 'Images';
const pages = {
  Banners: { icon: Megaphone, path: '/banners' },
  Products: { icon: Package, path: '/products' },
  Images: { icon: ImageIcon, path: '/images' },
};
const pageNames = Object.keys(pages) as Page[];
const newBannerPath = '/banners/new';
const studioRoutes = [
  ...pageNames.map((page) => ({ path: pages[page].path, page, editor: false, canvas: false })),
  { path: newBannerPath, page: 'Banners', editor: true, canvas: false },
  { path: `${newBannerPath}/canvas`, page: 'Banners', editor: true, canvas: true },
  { path: '/banners/:bannerId', page: 'Banners', editor: true, canvas: false },
  { path: '/banners/:bannerId/canvas', page: 'Banners', editor: true, canvas: true },
] satisfies { path: string; page: Page; editor: boolean; canvas: boolean }[];

function bannerPath(id: string | undefined, canvas = false) {
  const path = id === undefined ? newBannerPath : `/banners/${encodeURIComponent(id)}`;
  return canvas ? `${path}/canvas` : path;
}

type EditorLocationState = { fromBannerList?: boolean; fromBannerEditor?: boolean; editorKey?: string };

function bannerRoute(location: Location) {
  const match = matchRoutes(studioRoutes, location)?.[0];
  const state = location.state as EditorLocationState | null;
  const editorKey = match?.route.editor ? state?.editorKey ?? match.params.bannerId ?? location.key : undefined;
  return { match, state, editorKey };
}

function pendingNumberEdit() {
  const input = document.activeElement;
  return input instanceof HTMLInputElement && input.hasAttribute('data-pending-banner-edit') ? input : undefined;
}

const blankProduct = { id: '', name: '', url: '', logoId: null };
const acceptedImages = 'image/png,image/jpeg,image/webp,image/gif';
const sessionKey = 'relay-studio-session';
const savedDraftKey = (key: string) => `relay-studio-saved-draft:${key}`;

function Login({ signedIn }: { signedIn: (token: string) => void }) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const session = await request<{ token: string }>('session', '', 'POST', { password });
      signedIn(session.token);
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  return <main className="login">
    <form className="login-card" aria-labelledby="login-title" onSubmit={(event) => void submit(event)}>
      <header className="login-heading">
        <Brand />
        <h1 id="login-title">Sign in</h1>
      </header>
      <label className="field">Studio password
        <Input className="h-10" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
      </label>
      <Button type="submit" className="h-10" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</Button>
    </form>
  </main>;
}

function Brand() {
  return <span className="brand"><svg aria-hidden="true" width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M3 8h16l-4-4m6 12H5l4 4M19 8l-4 4M5 16l4-4" /></svg>Relay Studio</span>;
}

function StudioSidebar({ page, busy, signOut }: {
  page: Page; busy: boolean; signOut: () => void;
}) {
  const { setOpenMobile } = useSidebar();
  return <Sidebar>
    <SidebarHeader><div className="px-2 py-2"><Brand /></div></SidebarHeader>
    <SidebarContent className="px-2">
      <nav aria-label="Studio"><SidebarMenu>
        {pageNames.map((item) => {
          const { icon: Icon, path } = pages[item];
          return <SidebarMenuItem key={item}>
            <SidebarMenuButton asChild isActive={page === item}>
              <Link to={path} aria-current={page === item ? 'page' : undefined} onClick={() => setOpenMobile(false)}>
                <Icon /><span>{item}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>;
        })}
      </SidebarMenu></nav>
    </SidebarContent>
    <SidebarFooter><SidebarMenu><SidebarMenuItem>
      <SidebarMenuButton disabled={busy} onClick={signOut}><LogOut /><span>Sign out</span></SidebarMenuButton>
    </SidebarMenuItem></SidebarMenu></SidebarFooter>
  </Sidebar>;
}

function Studio({ token, signedOut }: { token: string; signedOut: () => void }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { match, state: editorState, editorKey } = bannerRoute(location);
  const page = match?.route.page ?? 'Banners';
  const routeBannerId = match?.params.bannerId;
  const canvasOpen = !!match?.route.canvas;
  const bannerId = routeBannerId ?? (editorKey && editorKey !== 'default'
    ? sessionStorage.getItem(savedDraftKey(editorKey)) ?? undefined : undefined);
  const [dirty, setDirty] = useState(false);
  const blocker = useBlocker(({ nextLocation }) => {
    if (!editorKey) return false;
    const pending = pendingNumberEdit();
    if (bannerRoute(nextLocation).editorKey === editorKey) {
      pending?.blur();
      return false;
    }
    return dirty || !!pending;
  });

  useEffect(() => {
    if (editorKey && bannerId && !routeBannerId) {
      void navigate(bannerPath(bannerId, canvasOpen), { replace: true, state: { ...editorState, editorKey } });
    } else if (editorKey === 'default' && !routeBannerId) {
      // A directly opened new draft needs its own identity in browser history.
      void navigate(bannerPath(undefined, canvasOpen), {
        replace: true,
        state: { ...editorState, editorKey: crypto.randomUUID() },
      });
    }
  }, [editorKey, bannerId, routeBannerId, canvasOpen, editorState, navigate]);

  useEffect(() => {
    if (!editorKey) return;
    function warnBeforeUnload(event: BeforeUnloadEvent) {
      if (!dirty && !pendingNumberEdit()) return;
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', warnBeforeUnload);
    return () => window.removeEventListener('beforeunload', warnBeforeUnload);
  }, [dirty, editorKey]);
  const [products, setProducts] = useState<StudioProduct[]>([]);
  const [banners, setBanners] = useState<StudioBanner[]>([]);
  const [assets, setAssets] = useState<StudioAsset[]>([]);
  const [assetEditor, setAssetEditor] = useState<{ asset: StudioAsset; mode: 'edit' | 'replace' } | null>(null);
  const [productForm, setProductForm] = useState<{ product: StudioProduct; existing: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [draggingImage, setDraggingImage] = useState(false);
  const imageUpload = useRef<HTMLInputElement>(null);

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
    setLoadFailed(false);
  }

  async function loadStudio() {
    setLoading(true);
    try {
      await refresh();
    } catch (reason) {
      setLoadFailed(true);
      toast.error(reason instanceof Error ? reason.message : 'Could not load Studio.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadStudio();
  }, [token]);

  const banner = banners.find(({ id }) => id === bannerId) ?? null;
  const missingBanner = !loading && !loadFailed && !!bannerId && !banner;
  useEffect(() => {
    if (missingBanner) toast.error('Banner not found.', { id: `missing-banner:${bannerId}` });
  }, [missingBanner, bannerId]);

  async function action(run: () => Promise<void>) {
    setBusy(true);
    try {
      await run();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    setProductForm(null);
    setAssetEditor(null);
    setDraggingImage(false);
  }, [location.pathname]);

  async function upload(file: File) {
    const data = new FormData();
    data.append('file', file);
    const asset = await api<StudioAsset>('assets', 'POST', data);
    setAssets((current) => [...current, asset].sort((a, b) => a.name.localeCompare(b.name)));
    return asset;
  }

  function uploadImage(file: File) {
    void action(async () => { await upload(file); });
  }

  function handleFileDrag(event: DragEvent<HTMLDivElement>) {
    if (!event.dataTransfer.types.includes('Files') ||
      !(event.target instanceof Node) || !event.currentTarget.contains(event.target)) return false;
    event.preventDefault();
    return true;
  }

  function openAsset(asset: StudioAsset, mode: 'edit' | 'replace' = 'edit') {
    if (busy) return;
    setAssetEditor({ asset, mode });
  }

  function openProduct(product: StudioProduct, existing: boolean) {
    if (busy) return;
    setProductForm({ product, existing });
  }

  function renameAsset(id: string, name: string) {
    void action(async () => {
      const asset = await api<StudioAsset>(`assets/${encodeURIComponent(id)}`, 'PATCH', { name });
      setAssets((current) => current.map((item) => item.id === id ? asset : item).sort((a, b) => a.name.localeCompare(b.name)));
      setAssetEditor(null);
    });
  }

  function replaceAsset(id: string, file: File) {
    void action(async () => {
      const data = new FormData();
      data.append('file', file, 'upload');
      const asset = await api<StudioAsset>(`assets/${encodeURIComponent(id)}`, 'PUT', data);
      setAssets((current) => current.map((item) => item.id === id ? asset : item));
      setAssetEditor(null);
    });
  }

  async function saveBanner(value: StudioDraft, publish: boolean) {
    const id = bannerId;
    const path = id ? `banners/${encodeURIComponent(id)}` : 'banners';
    const result = await api<StudioBanner>(publish ? `${path}/publish` : path, publish || !id ? 'POST' : 'PUT', value);
    setBanners((current) => id ? current.map((item) => item.id === id ? { ...item, ...result } : item) : [...current, result]);
    if (!id && editorKey) {
      // The form's earlier history entry still points to /banners/new after a save from Canvas.
      sessionStorage.setItem(savedDraftKey(editorKey), result.id);
    }
    return result;
  }

  function openBanner(banner: StudioBanner) {
    void navigate(bannerPath(banner.id), { state: { fromBannerList: true } });
  }

  function duplicateBanner({ targetProductId, format, draft }: StudioBanner) {
    void action(async () => {
      const copy = await api<StudioBanner>('banners', 'POST', { targetProductId, format, draft } satisfies StudioDraft);
      setBanners((current) => [...current, copy]);
    });
  }

  function deleteBanner(id: string) {
    void action(async () => {
      await api(`banners/${encodeURIComponent(id)}`, 'DELETE');
      setBanners((current) => current.filter((banner) => banner.id !== id));
    });
  }

  function resetAnalytics(id: string, scope: 'banner' | 'product') {
    void action(async () => {
      const path = scope === 'banner' ? encodeURIComponent(id) : `by-product/${encodeURIComponent(id)}`;
      const reset = new Set(await api<string[]>(`banners/${path}/analytics`, 'DELETE'));
      setBanners((current) => current.map((banner) =>
        reset.has(banner.id) ? { ...banner, impressions: 0, uniqueImpressions: 0, clicks: 0, sourceImpressions: [] } : banner,
      ));
      toast.success('Analytics reset');
    });
  }

  async function translateBanner(id: string, locale?: StudioDraft['draft']['sourceLocale']) {
    const result = await api<StudioBanner>(`banners/${encodeURIComponent(id)}/translations`, 'POST', { locale });
    setBanners((current) => current.map((item) => item.id === id ? { ...item, ...result } : item));
    return result;
  }

  if (!match) return <Navigate to={pages.Banners.path} replace />;

  const sidebar = <StudioSidebar page={page} busy={busy} signOut={() => {
    if ((dirty || pendingNumberEdit()) && !window.confirm('Discard unsaved banner changes and sign out?')) return;
    void action(async () => {
      await api('session', 'DELETE');
      signedOut();
    });
  }} />;

  if (match.route.editor) {
    function back() {
      if (editorState?.fromBannerList) void navigate(-1);
      else void navigate(pages.Banners.path, { replace: true });
    }
    function setCanvasOpen(open: boolean) {
      if (!open && editorState?.fromBannerEditor) {
        void navigate(-1);
        return;
      }
      void navigate(bannerPath(bannerId, open), {
        replace: !open,
        state: { ...editorState, editorKey, fromBannerEditor: open },
      });
    }

    return <SidebarProvider>
      <AlertDialog open={blocker.state === 'blocked'} onOpenChange={(open) => {
        if (!open && blocker.state === 'blocked') blocker.reset();
      }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard unsaved changes?</AlertDialogTitle>
            <AlertDialogDescription>Your changes to this banner will be lost if you leave without saving.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <Button variant="destructive" onClick={() => {
              if (blocker.state === 'blocked') blocker.proceed();
            }}>Discard changes</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {!canvasOpen && sidebar}
      <SidebarInset className="min-w-0">
        {loading ? <p role="status">Loading Studio…</p> :
          loadFailed || missingBanner ? <div className="workspace">
            <Button variant="outline" onClick={back}>Back to banners</Button>
          </div> :
          <BannerEditor key={editorKey} banner={banner} products={products} assets={assets}
            upload={upload} save={saveBanner} translate={translateBanner} back={back} canvasOpen={canvasOpen}
            setCanvasOpen={setCanvasOpen} onDirtyChange={setDirty} />}
      </SidebarInset>
    </SidebarProvider>;
  }

  return <SidebarProvider
    onDragOver={page === 'Images' ? (event) => {
      if (!handleFileDrag(event)) return;
      const allowed = !busy && !loading && !loadFailed;
      event.dataTransfer.dropEffect = allowed ? 'copy' : 'none';
      setDraggingImage(allowed);
    } : undefined}
    onDragLeave={page === 'Images' ? (event) => {
      if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
      setDraggingImage(false);
    } : undefined}
    onDrop={page === 'Images' ? (event) => {
      setDraggingImage(false);
      if (!handleFileDrag(event) || busy || loading || loadFailed) return;
      const { files } = event.dataTransfer;
      if (files.length === 1) uploadImage(files[0]);
      else if (files.length > 1) toast.error('Drop one image at a time.');
    } : undefined}>
    {sidebar}
    {page === 'Images' && draggingImage && <div className="pointer-events-none fixed inset-0 z-40 grid place-items-center bg-background/85">
      <div className="flex flex-col items-center gap-3 rounded-lg border-2 border-dashed border-ring bg-background px-10 py-8 shadow-sm">
        <Upload className="size-6" aria-hidden="true" />
        <p className="font-medium">Drop an image to upload</p>
      </div>
    </div>}
    <SidebarInset className="min-w-0">
        <StudioHeader title={page}>
          {!loading && !loadFailed && page === 'Banners' && <Button size="sm" disabled={!products.length} onClick={() => void navigate(newBannerPath, { state: { fromBannerList: true } })}>
            <Plus />New banner
          </Button>}
          {!loading && !loadFailed && page === 'Products' && <Button size="sm" disabled={busy} onClick={() => openProduct(blankProduct, false)}>
            <Plus />New product
          </Button>}
          {!loading && !loadFailed && page === 'Images' && <>
            <Button size="sm" disabled={busy} onClick={() => imageUpload.current?.click()}><Upload />Upload image</Button>
            <input ref={imageUpload} type="file" hidden disabled={busy} accept={acceptedImages} onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) uploadImage(file);
            }} />
          </>}
        </StudioHeader>
        <div className="workspace">
          {loading ? <p role="status">Loading Studio…</p> : loadFailed ? (
            <Button variant="outline" onClick={() => void loadStudio()}>Retry loading Studio</Button>
          ) : <>
            {page === 'Banners' && <>
              {banners.length ? <div className="overflow-hidden rounded-md border"><Table>
                <TableHeader><TableRow><TableHead>Banner</TableHead><TableHead>Format</TableHead><TableHead>Status</TableHead><TableHead>Impressions</TableHead><TableHead>Sources</TableHead><TableHead>Unique impressions</TableHead><TableHead>Clicks</TableHead><TableHead><span className="sr-only">Actions</span></TableHead></TableRow></TableHeader>
                <TableBody>{banners.map((banner) => <EditableTableRow key={banner.id} onEdit={() => openBanner(banner)}>
                  <TableCell><strong>{banner.draft.layers?.find(({ name }) => name === 'title')?.text ||
                    banner.draft.translations[banner.draft.sourceLocale]?.title ||
                    products.find(({ id }) => id === banner.targetProductId)?.name || banner.targetProductId}</strong></TableCell>
                  <TableCell className="capitalize">{banner.format}</TableCell>
                  <TableCell><Badge variant={banner.published ? 'default' : 'secondary'}>{banner.published ? 'Published' : 'Draft'}</Badge></TableCell>
                  <TableCell>{banner.impressions.toLocaleString()}</TableCell>
                  <TableCell>{banner.sourceImpressions?.length ? <ul className="space-y-1">
                    {banner.sourceImpressions.map(({ source, impressions }) => <li key={source} className="whitespace-normal break-all">
                      {source} ({impressions.toLocaleString()})
                    </li>)}
                  </ul> : '—'}</TableCell>
                  <TableCell>{banner.uniqueImpressions?.toLocaleString() ?? '—'}</TableCell>
                  <TableCell>{banner.clicks.toLocaleString()}</TableCell>
                  <TableCell className="w-0" data-row-actions>
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="icon-sm" aria-label="Edit banner" title="Edit banner" onClick={() => openBanner(banner)}><Pencil /></Button>
                      <Button variant="ghost" size="icon-sm" aria-label="Duplicate banner" title="Duplicate banner" disabled={busy} onClick={() => duplicateBanner(banner)}><Copy /></Button>
                      <ResetAnalyticsAction label="Reset banner analytics" disabled={busy}
                        description="This clears impressions, unique impressions, clicks, and delivery history for this banner."
                        onReset={() => resetAnalytics(banner.id, 'banner')} />
                      <DeleteIconAction label="Delete banner" confirmLabel="Delete banner" disabled={busy}
                        description={banner.published ? 'This permanently deletes the banner and removes it from delivery.' : 'This permanently deletes the draft.'}
                        onDelete={() => deleteBanner(banner.id)} />
                    </div>
                  </TableCell>
                </EditableTableRow>)}</TableBody>
              </Table></div> : <EmptyState icon={Megaphone} title="No banners yet" description={products.length ? 'Create your first banner.' : 'Register a product to create a banner.'}>
                {!products.length && <Button asChild variant="outline"><Link to={pages.Products.path}>Go to products</Link></Button>}
              </EmptyState>}
            </>}
            {page === 'Products' && <>
              {products.length ? <div className="overflow-hidden rounded-md border"><Table><TableHeader><TableRow><TableHead scope="col" className="w-16 text-center">Logo</TableHead><TableHead>Product</TableHead><TableHead>Product ID</TableHead><TableHead>URL</TableHead><TableHead><span className="sr-only">Actions</span></TableHead></TableRow></TableHeader>
                <TableBody>{products.map((product) => <EditableTableRow key={product.id} onEdit={() => openProduct(product, true)}>
                  <TableCell>
                    {product.logoId && <img className="mx-auto size-7 object-contain" alt=""
                      src={mediaUrl(product.logoId, assets.find(({ id }) => id === product.logoId)?.revision)} />}
                  </TableCell>
                  <TableCell><strong>{product.name}</strong></TableCell>
                  <TableCell><div className="flex items-center gap-1.5"><code className="text-xs">{product.id}</code><Button type="button" variant="ghost" size="icon-sm" aria-label={`Copy product ID ${product.id}`} title="Copy product ID" onClick={(event) => {
                    event.stopPropagation();
                    void navigator.clipboard.writeText(product.id).then(() => toast.success('Product ID copied')).catch(() => toast.error('Could not copy product ID'));
                  }}><Copy /></Button></div></TableCell>
                  <TableCell className="url">{product.url}</TableCell>
                  <TableCell className="w-0" data-row-actions><div className="flex justify-end gap-1">
                    <Button variant="ghost" size="icon-sm" aria-label={`Edit ${product.name}`} title="Edit product" disabled={busy} onClick={() => openProduct(product, true)}><Pencil /></Button>
                    <ResetAnalyticsAction label={`Reset analytics for ${product.name}`}
                      disabled={busy || !banners.some((banner) => (banner.published?.targetProductId ?? banner.targetProductId) === product.id)}
                      description="This clears impressions, unique impressions, clicks, and delivery history for banners promoting this product."
                      onReset={() => resetAnalytics(product.id, 'product')} />
                    <DeleteIconAction label={`Delete ${product.name}`} confirmLabel="Delete product and banners" disabled={busy}
                      description="This permanently deletes the product and every banner that promotes it in either a draft or a published version."
                      onDelete={() => void action(async () => {
                        await api(`products/${encodeURIComponent(product.id)}`, 'DELETE');
                        setProductForm((current) => current?.product.id === product.id ? null : current);
                        setProducts((current) => current.filter(({ id }) => id !== product.id));
                        setBanners((current) => current.filter((banner) =>
                          banner.targetProductId !== product.id && banner.published?.targetProductId !== product.id,
                        ));
                        await refresh();
                      })} />
                  </div></TableCell>
                </EditableTableRow>)}</TableBody></Table></div> : <EmptyState icon={Package} title="No products registered" description="Add a product to promote in your banners." />}
            </>}
            {page === 'Images' && <>
              {assets.length ? <div className="overflow-hidden rounded-md border"><Table>
                <TableHeader><TableRow><TableHead>Image</TableHead><TableHead>Type</TableHead><TableHead><span className="sr-only">Actions</span></TableHead></TableRow></TableHeader>
                <TableBody>{assets.map((asset) => <EditableTableRow key={asset.id} onEdit={() => openAsset(asset)}>
                  <TableCell><div className="flex items-center gap-3">
                    <img className="size-10 shrink-0 rounded bg-muted object-contain" src={mediaUrl(asset.id, asset.revision)} alt="" />
                    <span className="whitespace-normal wrap-anywhere">{asset.name}</span>
                  </div></TableCell>
                  <TableCell>{asset.mimeType}</TableCell>
                  <TableCell className="w-0" data-row-actions>
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="icon-sm" aria-label={`Edit ${asset.name}`} title="Edit image" disabled={busy} onClick={() => openAsset(asset)}><Pencil /></Button>
                      <Button variant="ghost" size="icon-sm" aria-label={`Replace ${asset.name}`} title="Replace image" disabled={busy} onClick={() => openAsset(asset, 'replace')}><Replace /></Button>
                      <DeleteIconAction label={`Delete ${asset.name}`} confirmLabel="Delete image" disabled={busy}
                        description="This permanently deletes the image from the library." onDelete={() => void action(async () => {
                          await api(`assets/${encodeURIComponent(asset.id)}`, 'DELETE');
                          setAssets((current) => current.filter(({ id }) => id !== asset.id));
                        })} />
                    </div>
                  </TableCell>
                </EditableTableRow>)}</TableBody>
              </Table></div> : <EmptyState icon={ImageIcon} title="No images uploaded" description="Drop an image here or choose Upload image." />}
            </>}
          </>}
        </div>
      <Dialog open={productForm !== null} onOpenChange={(open) => {
        if (!open && !busy) {
          setProductForm(null);
        }
      }}>
        {productForm && <DialogContent showCloseButton={!busy} aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{productForm.existing ? 'Edit product' : 'Register product'}</DialogTitle>
          </DialogHeader>
          <form className="grid gap-4" onSubmit={(event) => {
            event.preventDefault();
            if (busy) return;
            void action(async () => {
              const { existing, product } = productForm;
              const saved = await api<StudioProduct>(existing ? `products/${encodeURIComponent(product.id)}` : 'products', existing ? 'PUT' : 'POST', { name: product.name, url: product.url, logoId: product.logoId ?? null });
              setProducts((current) => [...current.filter(({ id }) => id !== saved.id), saved].sort((a, b) => a.name.localeCompare(b.name)));
              setProductForm(null);
            });
          }}>
            {([['name', 'Name'], ['url', 'Product URL']] as const).map(([field, label]) => <label key={field} className="field">{label}
              <Input required type={field === 'url' ? 'url' : 'text'} disabled={busy} value={productForm.product[field]} onChange={(event) => setProductForm({
                ...productForm, product: { ...productForm.product, [field]: event.target.value },
              })} />
            </label>)}
            <div className="field">
              <label htmlFor="product-logo">Logo</label>
              <StudioSelect id="product-logo" value={productForm.product.logoId ?? 'none'} disabled={busy}
                options={[{ value: 'none', label: 'No logo' }, ...assets.map(({ id, name, revision }) => ({
                  value: id, label: name, image: mediaUrl(id, revision),
                }))]}
                onChange={(id) => setProductForm({
                  ...productForm, product: { ...productForm.product, logoId: id === 'none' ? null : id },
                })} />
              {!assets.length && <p className="text-sm text-muted-foreground">Upload an image in Images to use it as a logo.</p>}
            </div>
            <DialogFooter>
              <DialogClose asChild><Button type="button" variant="outline" disabled={busy}>Cancel</Button></DialogClose>
              <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save product'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>}
      </Dialog>
      <Dialog open={assetEditor !== null} onOpenChange={(open) => {
        if (!open && !busy) {
          setAssetEditor(null);
        }
      }}>
        {assetEditor && <DialogContent showCloseButton={!busy}>
          <DialogHeader>
            <DialogTitle>{assetEditor.mode === 'edit' ? 'Edit image' : 'Replace image'}</DialogTitle>
            <DialogDescription>{assetEditor.mode === 'edit'
              ? 'Change the name shown in the image library.'
              : `Keep ${assetEditor.asset.name} and update the image everywhere it is used.`}</DialogDescription>
          </DialogHeader>
          <form className="grid gap-4" onSubmit={(event) => {
            event.preventDefault();
            if (busy) return;
            const data = new FormData(event.currentTarget);
            if (assetEditor.mode === 'edit') {
              renameAsset(assetEditor.asset.id, String(data.get('name') ?? ''));
            } else {
              const file = data.get('image');
              if (file instanceof File && file.size) replaceAsset(assetEditor.asset.id, file);
            }
          }}>
            {assetEditor.mode === 'edit' ? <label className="field">Image name
              <Input name="name" defaultValue={assetEditor.asset.name} required maxLength={255} disabled={busy} />
            </label> : <label className="field">New image file
              <Input name="image" type="file" accept={acceptedImages} required disabled={busy} />
            </label>}
            <DialogFooter>
              <DialogClose asChild><Button type="button" variant="outline" disabled={busy}>Cancel</Button></DialogClose>
              <Button type="submit" disabled={busy}>{assetEditor.mode === 'edit'
                ? (busy ? 'Saving…' : 'Save name')
                : (busy ? 'Replacing…' : 'Replace image')}</Button>
            </DialogFooter>
          </form>
        </DialogContent>}
      </Dialog>
    </SidebarInset>
  </SidebarProvider>;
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

const router = createBrowserRouter([{ path: '*', element: <App /> }]);
createRoot(document.getElementById('root')!).render(<>
  <RouterProvider router={router} />
  <Toaster position="bottom-right" toastOptions={{ error: { ariaProps: { role: 'alert', 'aria-live': 'assertive' } } }} />
</>);
