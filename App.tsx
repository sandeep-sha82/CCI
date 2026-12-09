import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, Image, KeyboardAvoidingView, Modal, Platform,
  Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, View,
} from 'react-native';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import type { EmailOtpType, Session } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from './src/supabase';

WebBrowser.maybeCompleteAuthSession();

type Category = { id: string; title: string; icon: string; active?: boolean };
type Service = { id: string; category_id: string; title: string; description: string; price: number; eta: string; active: boolean; category?: { title: string; icon?: string } | null };
type Order = { id: string; user_id?: string; created_at: string; status: string; subtotal: number; contact_email?: string; contact_phone?: string; order_items?: { service_title: string; quantity: number; unit_price: number }[] };
type CartLine = { service: Service; quantity: number };
type Screen = 'home' | 'orders' | 'account' | 'admin';

const C = { ink: '#1D2A31', muted: '#74828A', teal: '#117C78', tealDark: '#0C625F', mist: '#E7F3F1', paper: '#FFFFFF', canvas: '#F4F7F7', line: '#E5EBEB', amber: '#F0AE55', green: '#32856F', red: '#B45046' };
const demoCategories: Category[] = [
  { id: 'identity', title: 'Identity', icon: '▣' }, { id: 'tax', title: 'Tax & PAN', icon: '₹' },
  { id: 'transport', title: 'Driving', icon: '↗' }, { id: 'other', title: 'Other services', icon: '•••' },
];
const demoServices: Service[] = [
  { id: 'demo-pan', category_id: 'tax', title: 'PAN card assistance', description: 'New application or corrections, with guided document support.', price: 249, eta: 'Usually 3–5 days', active: true, category: { title: 'Tax & PAN', icon: '₹' } },
  { id: 'demo-aadhaar', category_id: 'identity', title: 'Aadhaar update guidance', description: 'Help with address or detail update steps and appointment booking.', price: 199, eta: 'Usually 2–4 days', active: true, category: { title: 'Identity', icon: '▣' } },
  { id: 'demo-dl', category_id: 'transport', title: 'Driving licence support', description: 'Application guidance, required documents and status follow-up.', price: 399, eta: 'Usually 5–8 days', active: true, category: { title: 'Driving', icon: '↗' } },
  { id: 'demo-voter', category_id: 'other', title: 'Voter ID assistance', description: 'Support for a new voter registration or corrections.', price: 199, eta: 'Usually 4–7 days', active: true, category: { title: 'Other services', icon: '•••' } },
];
const statusLabels = ['Received', 'In review', 'In progress', 'Completed'];

function money(n: number) { return `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(n || 0)}`; }
function shortDate(date: string) { return new Date(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }); }

function BagIcon() {
  return <View style={s.bagIcon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <View style={s.bagHandle} />
    <View style={s.bagBody} />
  </View>;
}

function PersonIcon({ active }: { active: boolean }) {
  return <View style={s.personIcon}>
    <View style={[s.personHead, active && s.personIconActive]} />
    <View style={[s.personBody, active && s.personIconActive]} />
  </View>;
}

function EyeIcon({ visible }: { visible: boolean }) {
  return <View style={s.eyeIcon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <View style={s.eyeShape}><View style={s.eyePupil} /></View>
    {!visible && <View style={s.eyeSlash} />}
  </View>;
}

export default function App() {
  return <SafeAreaProvider><AppContent /></SafeAreaProvider>;
}

function AppContent() {
  const [session, setSession] = useState<Session | null>(null);
  const [screen, setScreen] = useState<Screen>('home');
  const [busy, setBusy] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [categories, setCategories] = useState<Category[]>(demoCategories);
  const [services, setServices] = useState<Service[]>(demoServices);
  const [orders, setOrders] = useState<Order[]>([]);
  const [cart, setCart] = useState<Record<string, CartLine>>({});
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [query, setQuery] = useState('');
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authStep, setAuthStep] = useState<'credentials' | 'otp'>('credentials');
  const [authId, setAuthId] = useState('');
  const [authMobile, setAuthMobile] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [otp, setOtp] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [emailWelcome, setEmailWelcome] = useState(false);
  const [emailConfirmError, setEmailConfirmError] = useState('');
  const [cartOpen, setCartOpen] = useState(false);
  const [adminTab, setAdminTab] = useState<'services' | 'orders' | 'reports' | 'brand'>('services');
  const [appLogoUrl, setAppLogoUrl] = useState('');
  const [logoUrlDraft, setLogoUrlDraft] = useState('');
  const [reportFilter, setReportFilter] = useState<'all' | 'active' | 'in_progress' | 'completed'>('all');
  const [activeUsersOpen, setActiveUsersOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Service | null>(null);
  const [serviceTitle, setServiceTitle] = useState('');
  const [serviceDescription, setServiceDescription] = useState('');
  const [servicePrice, setServicePrice] = useState('');
  const [serviceEta, setServiceEta] = useState('');
  const [serviceCategory, setServiceCategory] = useState('');
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [newCategory, setNewCategory] = useState('');

  const cartLines = Object.values(cart);
  const cartCount = cartLines.reduce((sum, line) => sum + line.quantity, 0);
  const cartTotal = cartLines.reduce((sum, line) => sum + Number(line.service.price) * line.quantity, 0);
  const filteredServices = useMemo(() => services.filter((s) => s.active && (categoryFilter === 'All' || (s.category?.title || categories.find((c) => c.id === s.category_id)?.title) === categoryFilter) && `${s.title} ${s.description}`.toLowerCase().includes(query.toLowerCase())), [services, categoryFilter, categories, query]);

  const loadCatalog = useCallback(async (includeInactive = false) => {
    if (!isSupabaseConfigured) return;
    const [cats, rows] = await Promise.all([
      includeInactive ? supabase.from('service_categories').select('id,title,icon,active').order('sort_order') : supabase.from('service_categories').select('id,title,icon,active').eq('active', true).order('sort_order'),
      supabase.from('services').select('id,category_id,title,description,price,eta,active,category:service_categories(title,icon)').order('sort_order'),
    ]);
    if (!cats.error && cats.data?.length) setCategories(cats.data as Category[]);
    if (!rows.error && rows.data) setServices(rows.data as unknown as Service[]);
  }, []);

  const loadBranding = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const { data, error } = await supabase.from('service_app_settings').select('app_logo_url').eq('id', 1).maybeSingle();
    if (!error && data) {
      const url = data.app_logo_url || '';
      setAppLogoUrl(url);
      setLogoUrlDraft(url);
    }
  }, []);

  const refreshAccount = useCallback(async (current: Session | null) => {
    if (!current) { setIsAdmin(false); setOrders([]); return; }
    const { data } = await supabase.from('service_admins').select('user_id').eq('user_id', current.user.id).maybeSingle();
    setIsAdmin(Boolean(data));
    if (data) await loadCatalog(true);
    const { data: mine } = await supabase.from('service_orders').select('id,user_id,created_at,status,subtotal,contact_email,contact_phone,order_items(service_title,quantity,unit_price)').order('created_at', { ascending: false });
    if (mine) setOrders(mine as unknown as Order[]);
  }, [loadCatalog]);

  useEffect(() => {
    let alive = true;
    let callbackInProgress = false;
    async function handleEmailCallback(url: string) {
      if (!isSupabaseConfigured || callbackInProgress || !url.includes('/auth/callback')) return;
      callbackInProgress = true;
      try {
        const callback = new URL(url);
        const params = new URLSearchParams(callback.search);
        const hashParams = new URLSearchParams(callback.hash.replace(/^#/, ''));
        const authError = params.get('error_description') || hashParams.get('error_description');
        if (authError) throw new Error(authError.replace(/\+/g, ' '));

        const code = params.get('code');
        if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(url);
          if (error) throw error;
        } else {
          const tokenHash = params.get('token_hash') || hashParams.get('token_hash');
          const rawType = params.get('type') || hashParams.get('type');
          const accessToken = hashParams.get('access_token');
          const refreshToken = hashParams.get('refresh_token');
          if (tokenHash && ['email', 'signup'].includes(rawType || '')) {
            const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: rawType as EmailOtpType });
            if (error) throw error;
          } else if (accessToken && refreshToken) {
            const { error } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
            if (error) throw error;
          } else {
            throw new Error('This confirmation link is incomplete or has expired. Request a new email and try again.');
          }
        }
        if (alive) {
          setEmailConfirmError('');
          setAuthOpen(false);
          setScreen('home');
          setEmailWelcome(true);
        }
      } catch (error) {
        if (alive) setEmailConfirmError(error instanceof Error ? error.message : 'We could not confirm this email. Please request a new confirmation link.');
      }
    }
    const linkSubscription = Linking.addEventListener('url', ({ url }) => { void handleEmailCallback(url); });
    void Linking.getInitialURL().then((url) => { if (url) return handleEmailCallback(url); }).catch(() => {});
    async function boot() {
      if (isSupabaseConfigured) {
        const { data } = await supabase.auth.getSession();
        if (alive) setSession(data.session);
        await loadCatalog();
        await loadBranding();
        if (alive) await refreshAccount(data.session);
        const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
          setSession(next);
          setTimeout(() => { if (alive) void refreshAccount(next); }, 0);
        });
        if (alive) setBusy(false);
        return () => { sub.subscription.unsubscribe(); linkSubscription.remove(); };
      }
      if (alive) setBusy(false);
      return () => linkSubscription.remove();
    }
    let cleanup: void | (() => void);
    void boot().then((fn) => { cleanup = fn; });
    return () => { alive = false; cleanup?.(); };
  }, [loadBranding, loadCatalog, refreshAccount]);

  function askAuth() { setAuthMode('login'); setAuthStep('credentials'); setAuthOpen(true); }
  function addToCart(service: Service) {
    if (!session) { Alert.alert('Sign in to continue', 'Please sign in or create an account before adding a service to your cart.', [{ text: 'Not now', style: 'cancel' }, { text: 'Sign in', onPress: askAuth }]); return; }
    setCart((prev) => ({ ...prev, [service.id]: { service, quantity: (prev[service.id]?.quantity || 0) + 1 } }));
  }
  function changeQuantity(id: string, delta: number) {
    setCart((prev) => { const line = prev[id]; if (!line) return prev; const quantity = line.quantity + delta; if (quantity <= 0) { const copy = { ...prev }; delete copy[id]; return copy; } return { ...prev, [id]: { ...line, quantity } }; });
  }

  async function submitAuth() {
    const id = authId.trim();
    if (!id || !authPassword) { Alert.alert('Enter your details', 'Add your email or phone number and password.'); return; }
    if (authMode === 'register' && !authMobile.trim()) { Alert.alert('Mobile number required', 'Enter a mobile number so the admin can contact you.'); return; }
    if (!isSupabaseConfigured) { Alert.alert('Supabase not connected', 'Add your Supabase URL and publishable key in .env to enable accounts.'); return; }
    setAuthBusy(true);
    try {
      const isEmail = id.includes('@');
      if (authMode === 'register') {
        const { data, error } = await supabase.auth.signUp(isEmail
          ? { email: id, password: authPassword, options: { emailRedirectTo: Linking.createURL('/auth/callback'), data: { mobile_number: authMobile.trim() } } }
          : { phone: id, password: authPassword, options: { data: { mobile_number: authMobile.trim() } } });
        if (error) throw error;
        if (!isEmail && !data.session) { setAuthStep('otp'); Alert.alert('Verify your phone', 'Enter the verification code sent by Supabase SMS.'); }
        else if (isEmail && !data.session) Alert.alert('Check your email', 'Confirm your email address, then sign in to continue.');
        else setAuthOpen(false);
      } else {
        const { error } = await supabase.auth.signInWithPassword(isEmail ? { email: id, password: authPassword } : { phone: id, password: authPassword });
        if (error) throw error;
        setAuthOpen(false);
      }
    } catch (error) { Alert.alert('Could not sign in', error instanceof Error ? error.message : 'Please try again.'); }
    finally { setAuthBusy(false); }
  }
  async function verifyPhone() {
    setAuthBusy(true);
    const { error } = await supabase.auth.verifyOtp({ phone: authId.trim(), token: otp.trim(), type: 'sms' });
    setAuthBusy(false);
    if (error) Alert.alert('Verification failed', error.message); else { setAuthOpen(false); setAuthStep('credentials'); }
  }
  async function googleSignIn() {
    if (authMode === 'register' && !authMobile.trim()) { Alert.alert('Mobile number required', 'Enter a mobile number so the admin can contact you.'); return; }
    if (!isSupabaseConfigured) { Alert.alert('Supabase not connected', 'Configure Google under Supabase Authentication and add your Supabase keys first.'); return; }
    try {
      setAuthBusy(true);
      const redirectTo = Linking.createURL('/auth/google');
      const { data, error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo, skipBrowserRedirect: true } });
      if (error) throw error;
      if (!data.url) throw new Error('Google sign in did not return a URL.');
      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      if (result.type === 'success' && result.url) {
        const { error: sessionError } = await supabase.auth.exchangeCodeForSession(result.url);
        if (sessionError) throw sessionError;
        if (authMode === 'register') {
          const { error: profileError } = await supabase.auth.updateUser({ data: { mobile_number: authMobile.trim() } });
          if (profileError) throw profileError;
        }
        setAuthOpen(false);
      }
    } catch (error) { Alert.alert('Google sign in', error instanceof Error ? error.message : 'Please try again.'); }
    finally { setAuthBusy(false); }
  }

  async function placeOrder() {
    if (!session) { setCartOpen(false); askAuth(); return; }
    if (!cartLines.length) return;
    const { data: orderId, error } = await supabase.rpc('place_service_order', {
      p_items: cartLines.map(({ service, quantity }) => ({ service_id: service.id, quantity })),
      p_contact_email: session.user.email || null,
      p_contact_phone: session.user.user_metadata?.mobile_number || session.user.phone || null,
    });
    if (error) { Alert.alert('Could not place request', error.message); return; }
    setCart({}); setCartOpen(false); setScreen('orders');
    await refreshAccount(session);
    const { data: notice, error: mailError } = await supabase.functions.invoke('notify-order', { body: { order_id: orderId } });
    Alert.alert('Request placed', mailError || notice?.notification !== 'sent' ? 'Your request is saved. The admin email alert needs to be configured; your order is visible in the admin dashboard.' : 'Your request has been saved and the admin has been notified. You can follow its status in My requests.');
  }

  function openServiceForm(service?: Service) {
    setEditing(service || null); setServiceTitle(service?.title || ''); setServiceDescription(service?.description || ''); setServicePrice(service ? String(service.price) : ''); setServiceEta(service?.eta || '');
    setServiceCategory(service?.category_id || categories[0]?.id || ''); setFormOpen(true);
  }
  async function saveService() {
    if (!serviceTitle.trim() || !serviceCategory || !Number.isFinite(Number(servicePrice))) { Alert.alert('Complete the form', 'A name, category, and valid price are required.'); return; }
    const values = { title: serviceTitle.trim(), description: serviceDescription.trim(), category_id: serviceCategory, price: Number(servicePrice), eta: serviceEta.trim() || 'To be confirmed', active: true };
    const result = editing ? await supabase.from('services').update(values).eq('id', editing.id) : await supabase.from('services').insert(values);
    if (result.error) { Alert.alert('Could not save service', result.error.message); return; }
    setFormOpen(false); await loadCatalog(isAdmin);
  }
  async function saveAppLogo() {
    const url = logoUrlDraft.trim();
    if (url && !/^https:\/\//i.test(url)) {
      Alert.alert('Use a secure image link', 'Paste a public HTTPS image URL, or leave the field empty to use the default CCI mark.');
      return;
    }
    const { error } = await supabase.from('service_app_settings').update({ app_logo_url: url || null }).eq('id', 1);
    if (error) { Alert.alert('Could not save logo', `${error.message}\n\nMake sure you have run the updated supabase/schema.sql file in this project.`); return; }
    setAppLogoUrl(url);
    Alert.alert('Logo updated', 'The new logo will appear in the app header for all users.');
  }
  async function deleteService(service: Service) {
    const { data: linkedItems, error: checkError } = await supabase
      .from('order_items')
      .select('service_orders!inner(status)')
      .eq('service_id', service.id);
    if (checkError) { Alert.alert('Could not check requests', checkError.message); return; }
    const activeCount = ((linkedItems || []) as unknown as { service_orders: { status: string } | null }[])
      .filter((item) => item.service_orders && !['completed', 'cancelled'].includes(item.service_orders.status)).length;
    if (activeCount > 0) {
      Alert.alert('Service has active requests', `${service.title} is used by ${activeCount} active request${activeCount === 1 ? '' : 's'}. Complete or cancel ${activeCount === 1 ? 'it' : 'them'} before deleting this service.`);
      return;
    }
    Alert.alert('Delete this service?', `${service.title} will be removed from the catalogue. Completed request history will keep its saved service name and price.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete service', style: 'destructive', onPress: async () => {
        const { error } = await supabase.from('services').delete().eq('id', service.id);
        if (error) { Alert.alert('Could not delete service', error.message); return; }
        await loadCatalog(true);
      } },
    ]);
  }
  async function createCategory() {
    const title = newCategory.trim(); if (!title) return;
    const { data, error } = await supabase.from('service_categories').insert({ title, icon: '▣', sort_order: categories.length }).select('id,title,icon,active').single();
    if (error) { Alert.alert('Could not add category', error.message); return; }
    setCategories((prev) => [...prev, data as Category]); setServiceCategory(data.id); setNewCategory(''); setCategoryOpen(false);
  }
  async function setOrderStatus(orderId: string, status: string) {
    const { error } = await supabase.from('service_orders').update({ status }).eq('id', orderId);
    if (error) Alert.alert('Could not update status', error.message); else await refreshAccount(session);
  }

  const Page = ({ children }: { children: React.ReactNode }) => <ScrollView contentContainerStyle={s.page} showsVerticalScrollIndicator={false}>{children}</ScrollView>;
  const pill = (label: string, active: boolean, onPress: () => void) => <Pressable key={label} onPress={onPress} style={[s.filterPill, active && s.filterPillActive]}><Text style={[s.filterText, active && s.filterTextActive]}>{label}</Text></Pressable>;

  function ServiceCard({ item }: { item: Service }) {
    const category = item.category?.title || categories.find((c) => c.id === item.category_id)?.title || 'Service';
    return <View style={s.serviceCard}>
      <View style={s.serviceIcon}><Text style={s.serviceGlyph}>{item.category?.icon || categories.find((c) => c.id === item.category_id)?.icon || '▣'}</Text></View>
      <View style={s.serviceInfo}><Text style={s.cardEyebrow}>{category.toUpperCase()}</Text><Text style={s.serviceName}>{item.title}</Text><Text style={s.bodyCopy} numberOfLines={2}>{item.description}</Text>
        <View style={s.serviceBottom}><View><Text style={s.price}>{money(item.price)}</Text><Text style={s.eta}>{item.eta}</Text></View><Pressable onPress={() => addToCart(item)} style={s.addButton}><Text style={s.addButtonText}>Add  +</Text></Pressable></View>
      </View>
    </View>;
  }

  function OrderCard({ order, admin = false }: { order: Order; admin?: boolean }) {
    const current = statusLabels.indexOf(order.status.replace('_', ' ').replace(/\b\w/g, (x) => x.toUpperCase()));
    return <View style={s.orderCard}><View style={s.orderTop}><View><Text style={s.orderCode}>REQUEST #{order.id.slice(0, 7).toUpperCase()}</Text><Text style={s.orderDate}>{shortDate(order.created_at)} · {money(order.subtotal)}</Text></View><Text style={s.orderStatus}>{order.status.replace('_', ' ')}</Text></View>
      {(order.order_items || []).map((item, i) => <Text key={i} style={s.orderItem}>{item.quantity} × {item.service_title}</Text>)}
      {admin && <><Text style={s.contactDetail}>{[order.contact_email, order.contact_phone].filter(Boolean).join(' · ') || 'No contact supplied'}</Text><View style={s.statusRow}>{statusLabels.map((status) => <Pressable key={status} onPress={() => void setOrderStatus(order.id, status.toLowerCase().replace(' ', '_'))} style={[s.statusStep, current >= statusLabels.indexOf(status) && s.statusStepOn]}><Text style={[s.statusStepText, current >= statusLabels.indexOf(status) && s.statusStepTextOn]}>{status}</Text></Pressable>)}</View></>}
      {!admin && <View style={s.progressTrack}><View style={[s.progressFill, { width: `${Math.max(12, ((current + 1) / statusLabels.length) * 100)}%` as `${number}%` }]} /></View>}
    </View>;
  }

  function Home() {
    return <Page>
      <View style={s.greetingRow}><View><Text style={s.greetingSmall}>WELCOME{session?.user.email ? `, ${session.user.email.split('@')[0].toUpperCase()}` : ''}</Text><Text style={s.greeting}>How can we help?</Text></View></View>
      <View style={s.hero}><View style={s.heroCopy}><Text style={s.heroOverline}>SIMPLE · GUIDED · SECURE</Text><Text style={s.heroTitle}>Important services,{ '\n' }made easier.</Text><Text style={s.heroSub}>Get personal assistance with everyday documents and applications.</Text><Pressable onPress={() => setCategoryFilter('All')} style={s.heroLink}><Text style={s.heroLinkText}>Explore services  →</Text></Pressable></View><View style={s.heroArt}><Text style={s.heroArtIcon}>▣</Text><View style={s.heroDot} /></View></View>
      {!isSupabaseConfigured && <View style={s.setupNotice}><Text style={s.setupNoticeText}>Preview mode · Connect Supabase to enable accounts and orders</Text></View>}
      <View style={s.sectionHead}><Text style={s.sectionTitle}>Browse categories</Text><Text style={s.sectionAction}>View all</Text></View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.categoryRow}>{pill('All', categoryFilter === 'All', () => setCategoryFilter('All'))}{categories.filter((c) => c.active !== false).map((c) => <Pressable key={c.id} onPress={() => setCategoryFilter(c.title)} style={[s.categoryTile, categoryFilter === c.title && s.categoryTileActive]}><Text style={s.categoryGlyph}>{c.icon || '▣'}</Text><Text style={[s.categoryName, categoryFilter === c.title && s.categoryNameActive]}>{c.title}</Text></Pressable>)}</ScrollView>
      <View style={s.sectionHead}><Text style={s.sectionTitle}>{categoryFilter === 'All' ? 'Popular services' : categoryFilter}</Text><Text style={s.sectionAction}>{filteredServices.length} services</Text></View>
      <TextInput value={query} onChangeText={setQuery} placeholder="Search for a service" placeholderTextColor="#9AA6AA" style={s.search} />
      {filteredServices.map((item) => <ServiceCard key={item.id} item={item} />)}
      <View style={s.trustNote}><Text style={s.trustMark}>✓</Text><Text style={s.trustText}>You stay in control. We guide your application and keep you updated at every step.</Text></View>
      <Text style={s.disclaimer}>CCI is an independent assistance service and is not a government app. Official government fees may be separate.</Text>
    </Page>;
  }
  function Requests() {
    if (!session) return <Page><View style={s.emptyState}><Text style={s.emptyIcon}>◎</Text><Text style={s.sectionTitle}>Your requests, in one place</Text><Text style={s.bodyCopy}>Sign in to see your applications and follow every progress update.</Text><Pressable style={s.primaryButton} onPress={askAuth}><Text style={s.primaryButtonText}>Sign in or create account</Text></Pressable></View></Page>;
    return <Page><Text style={s.screenTitle}>My requests</Text><Text style={s.screenSub}>Track your applications from start to finish.</Text>{orders.length ? orders.map((order) => <OrderCard key={order.id} order={order} />) : <View style={s.emptyState}><Text style={s.emptyIcon}>◎</Text><Text style={s.sectionTitle}>Nothing here yet</Text><Text style={s.bodyCopy}>Your active applications will show up here.</Text><Pressable style={s.primaryButton} onPress={() => setScreen('home')}><Text style={s.primaryButtonText}>Browse services</Text></Pressable></View>}</Page>;
  }
  function Account() {
    return <Page><Text style={s.screenTitle}>Your account</Text><View style={s.accountCard}><View style={s.avatar}><Text style={s.avatarText}>{session ? (session.user.email?.[0] || session.user.phone?.[0] || 'U').toUpperCase() : '?'}</Text></View><View style={{ flex: 1 }}><Text style={s.serviceName}>{session ? 'Signed in' : 'Welcome to CCI'}</Text><Text style={s.bodyCopy}>{session?.user.email || session?.user.phone || 'Sign in to manage your requests.'}</Text></View>{session && <Pressable onPress={() => void supabase.auth.signOut()}><Text style={s.link}>Sign out</Text></Pressable>}</View>
      {!session && <Pressable onPress={askAuth} style={s.primaryButton}><Text style={s.primaryButtonText}>Sign in or create account</Text></Pressable>}
      <View style={s.accountMenu}><Text style={s.menuHeading}>YOUR SERVICES</Text><Pressable style={s.menuRow} onPress={() => setScreen('orders')}><Text style={s.menuIcon}>◷</Text><Text style={s.menuText}>My applications</Text><Text style={s.chevron}>›</Text></Pressable><Pressable style={s.menuRow} onPress={() => Alert.alert('Help & support', 'Email support@sevadesk.example to reach our team.')}><Text style={s.menuIcon}>?</Text><Text style={s.menuText}>Help & support</Text><Text style={s.chevron}>›</Text></Pressable></View>
      {isAdmin && <Pressable onPress={() => setScreen('admin')} style={s.adminEntry}><Text style={s.adminEntryText}>⚙  Open admin dashboard</Text><Text style={s.chevron}>›</Text></Pressable>}
      <Text style={s.disclaimer}>Your login is managed securely by Supabase. Never share an OTP or password with anyone.</Text>
    </Page>;
  }
  function AdminReports() {
    const openStatuses = ['received', 'in_review', 'in_progress'];
    const openOrders = orders.filter((order) => openStatuses.includes(order.status));
    const customerMap = new Map<string, { email: string; phone: string }>();
    openOrders.forEach((order) => {
      if (!order.user_id) return;
      const contact = customerMap.get(order.user_id) || { email: '', phone: '' };
      if (!contact.email && order.contact_email) contact.email = order.contact_email;
      if (!contact.phone && order.contact_phone) contact.phone = order.contact_phone;
      customerMap.set(order.user_id, contact);
    });
    const activeCustomers = [...customerMap.entries()].map(([userId, contact]) => ({ userId, ...contact }));
    const activeUsers = activeCustomers.length;
    const completed = orders.filter((order) => order.status === 'completed');
    const earnings = completed.reduce((total, order) => total + Number(order.subtotal || 0), 0);
    const filtered = orders.filter((order) => reportFilter === 'all' || (reportFilter === 'active' ? openStatuses.includes(order.status) : order.status === reportFilter));
    const filters: [typeof reportFilter, string][] = [['all', 'All'], ['active', 'Active'], ['in_progress', 'In progress'], ['completed', 'Completed']];
    return <View>
      <View style={s.reportMetrics}>
        <Pressable accessibilityRole="button" accessibilityLabel={`View ${activeUsers} active users`} onPress={() => setActiveUsersOpen(true)} style={s.reportMetric}><Text style={s.reportMetricLabel}>ACTIVE USERS</Text><Text style={s.reportMetricValue}>{activeUsers}</Text><Text style={s.reportMetricHint}>Tap to see email and phone ›</Text></Pressable>
        <View style={s.reportMetric}><Text style={s.reportMetricLabel}>COMPLETED REQUESTS</Text><Text style={s.reportMetricValue}>{completed.length}</Text><Text style={s.reportMetricHint}>marked complete</Text></View>
        <View style={[s.reportMetric, s.reportMetricWide]}><Text style={s.reportMetricLabel}>TOTAL EARNINGS</Text><Text style={s.reportMetricValue}>{money(earnings)}</Text><Text style={s.reportMetricHint}>value of completed requests</Text></View>
      </View>
      <Text style={s.reportNote}>Active users are unique signed in customers with an open request. Earnings sum completed request totals; payments are not collected in the app yet.</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.reportFilters}>{filters.map(([value, label]) => <Pressable key={value} onPress={() => setReportFilter(value)} style={[s.reportFilter, reportFilter === value && s.reportFilterActive]}><Text style={[s.reportFilterText, reportFilter === value && s.reportFilterTextActive]}>{label}</Text></Pressable>)}</ScrollView>
      <Text style={s.sectionTitle}>Requests ({filtered.length})</Text>
      {filtered.length ? filtered.map((order) => <View key={order.id} style={s.reportRow}><View style={s.reportRowTop}><View style={{ flex: 1 }}><Text style={s.orderCode}>REQUEST · {order.id.slice(0, 8).toUpperCase()}</Text><Text style={s.orderDate}>{new Date(order.created_at).toLocaleDateString()}</Text></View><Text style={s.reportAmount}>{money(Number(order.subtotal || 0))}</Text></View><Text style={s.reportContact}>{[order.contact_email, order.contact_phone].filter(Boolean).join(' · ') || 'No contact details'}</Text><Text style={s.reportItems}>{(order.order_items || []).map((item) => `${item.quantity} × ${item.service_title}`).join(', ') || 'No item details'}</Text><View style={s.reportRowBottom}><Text style={s.reportStatus}>{order.status.replace(/_/g, ' ')}</Text><Text style={s.reportCustomer}>{order.user_id ? 'Registered customer' : 'Guest request'}</Text></View></View>) : <Text style={s.emptyInline}>No requests match this filter.</Text>}
      <Modal transparent animationType="slide" visible={activeUsersOpen} onRequestClose={() => setActiveUsersOpen(false)}><View style={s.modalShade}><View style={[s.authSheet, s.activeUsersSheet]}><View style={s.sheetHandle} /><View style={s.sheetTitleRow}><View><Text style={s.authEyebrow}>CUSTOMERS WITH OPEN REQUESTS</Text><Text style={s.authTitle}>Active users ({activeUsers})</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Close active users" onPress={() => setActiveUsersOpen(false)}><Text style={s.closeGlyph}>×</Text></Pressable></View>{activeCustomers.length ? <ScrollView keyboardShouldPersistTaps="handled">{activeCustomers.map((customer) => <View key={customer.userId} style={s.activeUserRow}><Text style={s.activeUserEmail}>{customer.email || 'Email not available'}</Text><Text style={s.activeUserPhone}>{customer.phone || 'Phone not available'}</Text></View>)}</ScrollView> : <Text style={s.emptyInline}>No registered users have open requests.</Text>}</View></View></Modal>
    </View>;
  }

  function Admin() {
    return <Page><View style={s.adminHeader}><View><Text style={s.screenTitle}>Admin desk</Text><Text style={s.screenSub}>Manage services and customer requests.</Text></View><Pressable onPress={() => setScreen('account')}><Text style={s.link}>Close</Text></Pressable></View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}><View style={[s.adminTabs, s.adminTabsWide]}><Pressable onPress={() => setAdminTab('services')} style={[s.adminTab, adminTab === 'services' && s.adminTabActive]}><Text style={[s.adminTabText, adminTab === 'services' && s.adminTabTextActive]}>Services</Text></Pressable><Pressable onPress={() => { setAdminTab('orders'); void refreshAccount(session); }} style={[s.adminTab, adminTab === 'orders' && s.adminTabActive]}><Text style={[s.adminTabText, adminTab === 'orders' && s.adminTabTextActive]}>Requests ({orders.length})</Text></Pressable><Pressable onPress={() => { setAdminTab('reports'); void refreshAccount(session); }} style={[s.adminTab, adminTab === 'reports' && s.adminTabActive]}><Text style={[s.adminTabText, adminTab === 'reports' && s.adminTabTextActive]}>Reports</Text></Pressable><Pressable onPress={() => setAdminTab('brand')} style={[s.adminTab, adminTab === 'brand' && s.adminTabActive]}><Text style={[s.adminTabText, adminTab === 'brand' && s.adminTabTextActive]}>Brand</Text></Pressable></View></ScrollView>
      {adminTab === 'services' ? <><View style={s.adminActionRow}><Text style={s.sectionTitle}>Service catalogue</Text><Pressable onPress={() => setCategoryOpen(true)}><Text style={s.link}>+ Category</Text></Pressable><Pressable onPress={() => openServiceForm()} style={s.addServiceButton}><Text style={s.addButtonText}>+ Service</Text></Pressable></View>{services.map((service) => <View key={service.id} style={s.adminService}><View style={{ flex: 1 }}><Text style={s.serviceName}>{service.title}{service.active ? '' : ' · Hidden'}</Text><Text style={s.bodyCopy}>{categories.find((c) => c.id === service.category_id)?.title} · {money(service.price)}</Text></View><Pressable onPress={() => openServiceForm(service)}><Text style={s.link}>Edit</Text></Pressable><Pressable onPress={async () => { const { error } = await supabase.from('services').update({ active: !service.active }).eq('id', service.id); if (!error) await loadCatalog(true); }}><Text style={service.active ? s.removeLink : s.link}>{service.active ? 'Hide' : 'Show'}</Text></Pressable><Pressable onPress={() => void deleteService(service)}><Text style={s.deleteLink}>Delete</Text></Pressable></View>)}</> : adminTab === 'orders' ? <>{orders.length ? orders.map((order) => <OrderCard key={order.id} order={order} admin />) : <Text style={s.emptyInline}>No requests yet. New orders appear here.</Text>}</> : adminTab === 'reports' ? <AdminReports /> : <View style={s.brandEditor}><Text style={s.sectionTitle}>App header logo</Text><Text style={s.bodyCopy}>Paste a public HTTPS image URL. Use a square PNG or WebP for best results.</Text><View style={s.logoPreview}>{logoUrlDraft.trim() ? <Image source={{ uri: logoUrlDraft.trim() }} style={s.logoPreviewImage} resizeMode="contain" onError={() => {}} /> : <Text style={s.logoPreviewGlyph}>C</Text>}</View><Text style={s.fieldLabel}>PUBLIC IMAGE URL</Text><TextInput style={s.input} value={logoUrlDraft} onChangeText={setLogoUrlDraft} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="https://example.com/cci-logo.png" placeholderTextColor="#98A5AA" /><Pressable onPress={() => void saveAppLogo()} style={s.primaryButton}><Text style={s.primaryButtonText}>Save logo</Text></Pressable><Pressable onPress={() => setLogoUrlDraft('')} style={s.clearLogoButton}><Text style={s.link}>Use default CCI logo</Text></Pressable><Text style={s.reportNote}>This changes the logo shown inside the app. The Android launcher icon is set separately when the app is built.</Text></View>}
    </Page>;
  }

  if (emailWelcome || emailConfirmError) return <View style={s.welcomeRoot}><StatusBar barStyle="dark-content" backgroundColor="#EEF7F4" /><View style={s.welcomeGlow} /><View style={s.welcomeCard}><View style={[s.welcomeSeal, Boolean(emailConfirmError) && s.welcomeSealError]}><Text style={s.welcomeCheck}>{emailConfirmError ? '!' : '✓'}</Text></View><Text style={s.welcomeEyebrow}>{emailConfirmError ? 'EMAIL CONFIRMATION' : 'WELCOME TO CCI'}</Text><Text style={s.welcomeTitle}>{emailConfirmError ? 'Let’s try that again.' : 'Congratulations!'}</Text><Text style={s.welcomeMessage}>{emailConfirmError ? emailConfirmError : 'Your email address is confirmed and your account is ready. You can now explore services and follow your requests in one place.'}</Text><Pressable onPress={() => { if (emailWelcome) { setEmailWelcome(false); setScreen('home'); } else { setEmailConfirmError(''); setAuthMode('login'); setAuthStep('credentials'); setAuthOpen(true); } }} style={s.primaryButton}><Text style={s.primaryButtonText}>{emailWelcome ? 'Continue to CCI' : 'Back to sign in'}</Text></Pressable></View><Text style={s.welcomeFooter}>Simple guidance for your important applications.</Text></View>;
  if (busy) return <View style={s.loading}><ActivityIndicator color={C.teal} /><Text style={s.bodyCopy}>Getting things ready…</Text></View>;
  return <View style={s.root}><StatusBar barStyle="dark-content" backgroundColor={C.canvas} />
    <SafeAreaView edges={['top']} style={s.headerSafeArea}><View style={s.header}><View style={s.brandRow}><View style={[s.brandMark, appLogoUrl && s.brandMarkCustom]}>{appLogoUrl ? <Image source={{ uri: appLogoUrl }} style={s.brandImage} resizeMode="contain" onError={() => setAppLogoUrl('')} /> : <Text style={s.brandGlyph}>C</Text>}</View><View><Text style={s.brandName}>CCI</Text><Text style={s.brandTag}>DOCUMENT SERVICES</Text></View></View><Pressable accessibilityRole="button" accessibilityLabel="Open cart" onPress={() => setCartOpen(true)} style={s.headerBag}><BagIcon />{cartCount > 0 && <View style={s.badge}><Text style={s.badgeText}>{cartCount}</Text></View>}</Pressable></View></SafeAreaView>
    <View style={{ flex: 1 }}>{screen === 'home' ? <Home /> : screen === 'orders' ? <Requests /> : screen === 'account' ? <Account /> : isAdmin ? <Admin /> : <Page><Text style={s.bodyCopy}>Admin access is not available for this account.</Text></Page>}</View>
    {screen !== 'admin' && <SafeAreaView edges={['bottom']} style={s.bottomSafeArea}><View style={s.bottomNav}>{([['home', '⌂', 'Home'], ['orders', '◷', 'My requests'], ['account', '', 'Account']] as [Screen, string, string][]).map(([key, icon, label]) => <Pressable key={key} onPress={() => { if (key === 'orders' && !session) askAuth(); setScreen(key); if (key === 'orders') void refreshAccount(session); }} style={s.navItem}>{key === 'account' ? <PersonIcon active={screen === key} /> : <Text style={[s.navIcon, key === 'orders' && s.navIconOrders, screen === key && s.navActive]}>{icon}</Text>}<Text style={[s.navLabel, screen === key && s.navActive]}>{label}</Text></Pressable>)}</View></SafeAreaView>}

    <Modal transparent animationType="slide" visible={authOpen} onRequestClose={() => setAuthOpen(false)}><KeyboardAvoidingView style={s.modalShade} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={Platform.OS === 'ios' ? 20 : 0}><View style={s.authSheet}><View style={s.sheetHandle} /><Pressable style={s.closeButton} onPress={() => setAuthOpen(false)}><Text style={s.closeGlyph}>×</Text></Pressable><ScrollView style={s.authFormScroll} contentContainerStyle={s.authScrollContent} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"><Text style={s.authEyebrow}>WELCOME TO CCI</Text><Text style={s.authTitle}>{authMode === 'login' ? 'Good to see you.' : 'Create your account.'}</Text><Text style={s.bodyCopy}>Sign in to add a service and keep track of your applications.</Text>
      {authStep === 'credentials' ? <><View style={s.modeToggle}><Pressable onPress={() => setAuthMode('login')} style={[s.modeTab, authMode === 'login' && s.modeActive]}><Text style={[s.modeText, authMode === 'login' && s.modeTextActive]}>Sign in</Text></Pressable><Pressable onPress={() => setAuthMode('register')} style={[s.modeTab, authMode === 'register' && s.modeActive]}><Text style={[s.modeText, authMode === 'register' && s.modeTextActive]}>Create account</Text></Pressable></View><TextInput style={s.input} value={authId} onChangeText={setAuthId} placeholder="Email address or phone number" placeholderTextColor="#98A5AA" autoCapitalize="none" keyboardType="email-address" />{authMode === 'register' && <TextInput style={s.input} value={authMobile} onChangeText={setAuthMobile} placeholder="Mobile number (required)" placeholderTextColor="#98A5AA" keyboardType="phone-pad" />}<View style={s.passwordInputRow}><TextInput style={[s.input, s.passwordField]} value={authPassword} onChangeText={setAuthPassword} placeholder="Password" placeholderTextColor="#98A5AA" secureTextEntry={!passwordVisible} /><Pressable accessibilityRole="button" accessibilityLabel={passwordVisible ? 'Hide password' : 'Show password'} onPress={() => setPasswordVisible((visible) => !visible)} style={s.passwordEyeButton}><EyeIcon visible={passwordVisible} /></Pressable></View><Pressable disabled={authBusy} onPress={() => void submitAuth()} style={s.primaryButton}>{authBusy ? <ActivityIndicator color="#fff" /> : <Text style={s.primaryButtonText}>{authMode === 'login' ? 'Sign in' : 'Create account'}</Text>}</Pressable><View style={s.orLine}><View style={s.rule} /><Text style={s.orText}>OR</Text><View style={s.rule} /></View><Pressable onPress={() => void googleSignIn()} style={s.googleButton}><Text style={s.googleG}>G</Text><Text style={s.googleText}>Continue with Google</Text></Pressable><Text style={s.authFootnote}>By continuing, you agree to our Terms and Privacy Policy.</Text></> : <><TextInput style={s.input} value={otp} onChangeText={setOtp} placeholder="6-digit verification code" keyboardType="number-pad" /><Pressable disabled={authBusy} onPress={() => void verifyPhone()} style={s.primaryButton}><Text style={s.primaryButtonText}>Verify phone</Text></Pressable></>}
      </ScrollView></View></KeyboardAvoidingView></Modal>

    <Modal transparent animationType="slide" visible={cartOpen} onRequestClose={() => setCartOpen(false)}><View style={s.modalShade}><View style={[s.authSheet, s.cartSheet]}><View style={s.sheetHandle} /><View style={s.sheetTitleRow}><View><Text style={s.authEyebrow}>READY WHEN YOU ARE</Text><Text style={s.authTitle}>Your cart</Text></View><Pressable onPress={() => setCartOpen(false)}><Text style={s.closeGlyph}>×</Text></Pressable></View>{cartLines.length ? <><ScrollView style={{ maxHeight: 310 }}>{cartLines.map(({ service, quantity }) => <View key={service.id} style={s.cartLine}><View style={{ flex: 1 }}><Text style={s.serviceName}>{service.title}</Text><Text style={s.price}>{money(service.price)}</Text></View><View style={s.quantityControl}><Pressable onPress={() => changeQuantity(service.id, -1)} style={s.quantityButton}><Text style={s.quantityText}>−</Text></Pressable><Text style={s.quantityText}>{quantity}</Text><Pressable onPress={() => changeQuantity(service.id, 1)} style={s.quantityButton}><Text style={s.quantityText}>+</Text></Pressable></View></View>)}</ScrollView><View style={s.totalRow}><Text style={s.menuText}>Estimated total</Text><Text style={s.price}>{money(cartTotal)}</Text></View><Text style={s.authFootnote}>No online payment is collected yet. The admin will confirm the final charges.</Text><Pressable onPress={() => void placeOrder()} style={s.primaryButton}><Text style={s.primaryButtonText}>Place request  ·  {money(cartTotal)}</Text></Pressable></> : <View style={s.emptyState}><Text style={s.emptyIcon}>▱</Text><Text style={s.sectionTitle}>Your cart is empty</Text><Text style={s.bodyCopy}>Choose a service to get started.</Text><Pressable onPress={() => { setCartOpen(false); setScreen('home'); }} style={s.primaryButton}><Text style={s.primaryButtonText}>Browse services</Text></Pressable></View>}</View></View></Modal>

    <Modal transparent animationType="slide" visible={formOpen} onRequestClose={() => setFormOpen(false)}><KeyboardAvoidingView style={s.modalShade} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><View style={s.authSheet}><View style={s.sheetHandle} /><View style={s.sheetTitleRow}><Text style={s.authTitle}>{editing ? 'Edit service' : 'Add a service'}</Text><Pressable onPress={() => setFormOpen(false)}><Text style={s.closeGlyph}>×</Text></Pressable></View><ScrollView keyboardShouldPersistTaps="handled"><Text style={s.fieldLabel}>SERVICE NAME</Text><TextInput value={serviceTitle} onChangeText={setServiceTitle} style={s.input} placeholder="e.g. PAN card assistance" /><Text style={s.fieldLabel}>CATEGORY</Text><View style={s.selectRow}>{categories.map((c) => <Pressable key={c.id} onPress={() => setServiceCategory(c.id)} style={[s.selectPill, serviceCategory === c.id && s.selectPillOn]}><Text style={[s.filterText, serviceCategory === c.id && s.filterTextActive]}>{c.title}</Text></Pressable>)}</View><Text style={s.fieldLabel}>DESCRIPTION</Text><TextInput value={serviceDescription} onChangeText={setServiceDescription} style={[s.input, s.textArea]} multiline placeholder="What help is included?" /><Text style={s.fieldLabel}>PRICE (₹)</Text><TextInput value={servicePrice} onChangeText={setServicePrice} style={s.input} keyboardType="decimal-pad" placeholder="0" /><Text style={s.fieldLabel}>ESTIMATED TIME</Text><TextInput value={serviceEta} onChangeText={setServiceEta} style={s.input} placeholder="e.g. Usually 3–5 days" /><Pressable onPress={() => void saveService()} style={s.primaryButton}><Text style={s.primaryButtonText}>Save service</Text></Pressable></ScrollView></View></KeyboardAvoidingView></Modal>
    <Modal transparent animationType="slide" visible={categoryOpen} onRequestClose={() => setCategoryOpen(false)}><KeyboardAvoidingView style={s.modalShade} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><View style={s.authSheet}><View style={s.sheetHandle} /><View style={s.sheetTitleRow}><Text style={s.authTitle}>New category</Text><Pressable onPress={() => setCategoryOpen(false)}><Text style={s.closeGlyph}>×</Text></Pressable></View><TextInput value={newCategory} onChangeText={setNewCategory} style={s.input} placeholder="Category name" /><Pressable onPress={() => void createCategory()} style={s.primaryButton}><Text style={s.primaryButtonText}>Add category</Text></Pressable></View></KeyboardAvoidingView></Modal>
  </View>;
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.canvas }, loading: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12, backgroundColor: C.canvas }, welcomeRoot: { flex: 1, backgroundColor: '#EEF7F4', justifyContent: 'center', alignItems: 'center', padding: 24, overflow: 'hidden' }, welcomeGlow: { position: 'absolute', width: 290, height: 290, borderRadius: 145, backgroundColor: '#DDEFE9', top: -95, right: -85 }, welcomeCard: { width: '100%', maxWidth: 420, borderRadius: 26, backgroundColor: C.paper, padding: 26, alignItems: 'center', shadowColor: '#184B43', shadowOpacity: 0.08, shadowRadius: 22, shadowOffset: { width: 0, height: 12 }, elevation: 3 }, welcomeSeal: { width: 72, height: 72, borderRadius: 24, backgroundColor: C.mist, alignItems: 'center', justifyContent: 'center', marginBottom: 20 }, welcomeSealError: { backgroundColor: '#FBEDEA' }, welcomeCheck: { color: C.teal, fontSize: 34, fontWeight: '700' }, welcomeEyebrow: { color: C.teal, fontSize: 9, fontWeight: '800', letterSpacing: 1.7, textAlign: 'center' }, welcomeTitle: { color: C.ink, fontSize: 29, fontWeight: '800', letterSpacing: -0.9, textAlign: 'center', marginTop: 10 }, welcomeMessage: { color: C.muted, fontSize: 12, lineHeight: 19, textAlign: 'center', marginTop: 10 }, welcomeFooter: { position: 'absolute', bottom: 30, color: '#78928C', fontSize: 9, letterSpacing: 0.2 },
  headerSafeArea: { backgroundColor: C.canvas }, header: { height: 72, paddingTop: 6, paddingHorizontal: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: C.canvas }, brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 }, brandMark: { width: 38, height: 38, borderRadius: 13, backgroundColor: C.teal, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, brandMarkCustom: { backgroundColor: C.paper, borderWidth: 1, borderColor: C.line }, brandImage: { width: 34, height: 34, borderRadius: 10 }, brandGlyph: { color: 'white', fontSize: 22, fontWeight: '800' }, brandName: { color: C.ink, fontSize: 19, fontWeight: '800', letterSpacing: -0.6 }, brandTag: { color: C.muted, fontSize: 9, fontWeight: '700', letterSpacing: 1.5, marginTop: 1 }, headerBag: { width: 44, height: 44, borderRadius: 14, backgroundColor: C.paper, alignItems: 'center', justifyContent: 'center' }, bagIcon: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' }, bagHandle: { position: 'absolute', top: 1, width: 9, height: 8, borderWidth: 1.7, borderColor: C.ink, borderBottomWidth: 0, borderTopLeftRadius: 6, borderTopRightRadius: 6 }, bagBody: { width: 18, height: 16, marginTop: 7, borderWidth: 1.7, borderColor: C.ink, borderRadius: 4 }, badge: { position: 'absolute', top: -3, right: -3, width: 18, height: 18, borderRadius: 9, backgroundColor: C.amber, alignItems: 'center', justifyContent: 'center' }, badgeText: { fontSize: 11, fontWeight: '800', color: C.ink },
  page: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 28 }, greetingRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 17 }, greetingSmall: { fontSize: 10, color: C.muted, letterSpacing: 1.4, fontWeight: '700', marginBottom: 5 }, greeting: { fontSize: 27, fontWeight: '800', color: C.ink, letterSpacing: -0.8 },
  hero: { minHeight: 184, borderRadius: 23, backgroundColor: C.tealDark, padding: 19, overflow: 'hidden', flexDirection: 'row', marginBottom: 16 }, heroCopy: { flex: 1, zIndex: 1 }, heroOverline: { color: '#B8E2D8', fontSize: 9, fontWeight: '800', letterSpacing: 1.4 }, heroTitle: { color: 'white', fontWeight: '800', fontSize: 24, lineHeight: 29, letterSpacing: -0.6, marginTop: 9 }, heroSub: { maxWidth: 230, color: '#D0E8E3', fontSize: 11, lineHeight: 17, marginTop: 6 }, heroLink: { marginTop: 9 }, heroLinkText: { color: '#F7C979', fontWeight: '800', fontSize: 11 }, heroArt: { width: 74, alignItems: 'center', justifyContent: 'center' }, heroArtIcon: { fontSize: 57, color: '#B8DFD6', opacity: 0.85, transform: [{ rotate: '-12deg' }] }, heroDot: { position: 'absolute', width: 22, height: 22, right: 1, top: 32, borderRadius: 11, backgroundColor: C.amber }, setupNotice: { backgroundColor: '#FFF6E5', padding: 10, borderRadius: 10, marginBottom: 8 }, setupNoticeText: { color: '#8C6026', fontSize: 11, textAlign: 'center', fontWeight: '600' },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, marginBottom: 12 }, sectionTitle: { color: C.ink, fontSize: 17, fontWeight: '800', letterSpacing: -0.2 }, sectionAction: { color: C.teal, fontWeight: '700', fontSize: 11 }, categoryRow: { gap: 9, paddingBottom: 5, alignItems: 'center' }, filterPill: { paddingHorizontal: 13, paddingVertical: 10, borderRadius: 13, borderWidth: 1, borderColor: C.line, backgroundColor: C.paper }, filterPillActive: { backgroundColor: C.teal, borderColor: C.teal }, filterText: { color: C.muted, fontSize: 11, fontWeight: '700' }, filterTextActive: { color: 'white' }, categoryTile: { width: 80, height: 79, alignItems: 'center', justifyContent: 'center', borderRadius: 17, backgroundColor: C.paper, borderWidth: 1, borderColor: C.line, gap: 6 }, categoryTileActive: { borderColor: C.teal, backgroundColor: C.mist }, categoryGlyph: { color: C.teal, fontSize: 23, fontWeight: '700' }, categoryName: { color: C.muted, fontSize: 10, fontWeight: '700', textAlign: 'center' }, categoryNameActive: { color: C.tealDark }, search: { height: 45, borderWidth: 1, borderColor: C.line, borderRadius: 13, backgroundColor: C.paper, paddingHorizontal: 14, marginBottom: 11, color: C.ink, fontSize: 12 },
  serviceCard: { flexDirection: 'row', backgroundColor: C.paper, borderRadius: 18, padding: 13, marginBottom: 10, borderWidth: 1, borderColor: '#EAF0EF' }, serviceIcon: { width: 43, height: 43, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: C.mist, marginRight: 12 }, serviceGlyph: { color: C.teal, fontSize: 21, fontWeight: '700' }, serviceInfo: { flex: 1 }, cardEyebrow: { color: C.teal, fontSize: 9, fontWeight: '800', letterSpacing: 1 }, serviceName: { color: C.ink, fontSize: 14, fontWeight: '800', marginTop: 3 }, bodyCopy: { color: C.muted, fontSize: 11, lineHeight: 17, marginTop: 4 }, serviceBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 11 }, price: { color: C.ink, fontWeight: '800', fontSize: 15 }, eta: { color: C.muted, fontSize: 9, marginTop: 2 }, addButton: { borderRadius: 10, backgroundColor: C.mist, paddingHorizontal: 14, paddingVertical: 9 }, addButtonText: { color: C.tealDark, fontSize: 11, fontWeight: '800' }, trustNote: { flexDirection: 'row', backgroundColor: '#EAF4EF', padding: 13, borderRadius: 15, gap: 9, marginTop: 5 }, trustMark: { color: C.green, fontSize: 17, fontWeight: '800' }, trustText: { color: '#477264', flex: 1, fontSize: 11, lineHeight: 17 }, disclaimer: { color: '#9AA4A5', fontSize: 9, lineHeight: 14, marginTop: 15, textAlign: 'center' },
  bottomSafeArea: { backgroundColor: C.paper }, bottomNav: { height: 70, backgroundColor: C.paper, borderTopWidth: 1, borderColor: C.line, flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', paddingBottom: 4 }, navItem: { width: '33%', alignItems: 'center', gap: 3 }, navIcon: { color: '#95A1A3', fontSize: 25 }, navIconOrders: { fontSize: 30, lineHeight: 30 }, personIcon: { width: 25, height: 25, alignItems: 'center', justifyContent: 'center' }, personHead: { width: 9, height: 9, borderRadius: 5, borderWidth: 1.8, borderColor: '#95A1A3' }, personBody: { width: 17, height: 9, borderWidth: 1.8, borderBottomWidth: 0, borderColor: '#95A1A3', borderTopLeftRadius: 9, borderTopRightRadius: 9, marginTop: 2 }, personIconActive: { borderColor: C.teal }, navLabel: { color: '#95A1A3', fontSize: 9, fontWeight: '700' }, navActive: { color: C.teal },
  screenTitle: { color: C.ink, fontWeight: '800', fontSize: 25, letterSpacing: -0.7 }, screenSub: { color: C.muted, fontSize: 11, marginTop: 5, marginBottom: 17 }, emptyState: { alignItems: 'center', paddingVertical: 44, paddingHorizontal: 18, backgroundColor: C.paper, borderRadius: 20, marginTop: 23 }, emptyIcon: { color: '#B6D9D2', fontSize: 42, marginBottom: 12 }, primaryButton: { minHeight: 46, backgroundColor: C.teal, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginTop: 14, paddingHorizontal: 15 }, primaryButtonText: { color: 'white', fontSize: 12, fontWeight: '800' }, orderCard: { backgroundColor: C.paper, padding: 15, borderRadius: 17, borderWidth: 1, borderColor: C.line, marginBottom: 11 }, orderTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 11 }, orderCode: { color: C.muted, fontSize: 9, fontWeight: '800', letterSpacing: 1 }, orderDate: { color: C.ink, fontSize: 12, fontWeight: '700', marginTop: 5 }, orderStatus: { color: C.tealDark, backgroundColor: C.mist, borderRadius: 12, paddingHorizontal: 9, paddingVertical: 6, textTransform: 'capitalize', fontSize: 10, fontWeight: '800' }, orderItem: { color: C.muted, fontSize: 11, marginTop: 4 }, progressTrack: { height: 4, borderRadius: 2, backgroundColor: C.line, marginTop: 13, overflow: 'hidden' }, progressFill: { height: 4, backgroundColor: C.green, borderRadius: 2 }, accountCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.paper, borderRadius: 17, borderWidth: 1, borderColor: C.line, padding: 15, marginTop: 18 }, avatar: { width: 44, height: 44, borderRadius: 15, backgroundColor: C.mist, alignItems: 'center', justifyContent: 'center' }, avatarText: { color: C.teal, fontSize: 18, fontWeight: '800' }, link: { color: C.teal, fontSize: 11, fontWeight: '800' }, accountMenu: { backgroundColor: C.paper, marginTop: 15, borderRadius: 17, padding: 14 }, menuHeading: { color: '#98A4A6', fontSize: 9, fontWeight: '800', letterSpacing: 1.3, marginBottom: 5 }, menuRow: { height: 45, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: '#F0F3F3' }, menuIcon: { width: 30, color: C.teal, fontSize: 17 }, menuText: { color: C.ink, fontSize: 12, fontWeight: '600', flex: 1 }, chevron: { color: '#A4AEAF', fontSize: 22 }, adminEntry: { marginTop: 14, backgroundColor: C.mist, borderRadius: 13, padding: 14, flexDirection: 'row', justifyContent: 'space-between' }, adminEntryText: { color: C.tealDark, fontSize: 12, fontWeight: '800' },
  passwordInputRow: { flexDirection: 'row', alignItems: 'center', height: 46, borderWidth: 1, borderColor: C.line, borderRadius: 12, backgroundColor: '#FBFCFC', marginTop: 10 }, passwordField: { flex: 1, height: 44, borderWidth: 0, backgroundColor: 'transparent', marginTop: 0 }, passwordEyeButton: { width: 46, height: 44, alignItems: 'center', justifyContent: 'center' }, eyeIcon: { width: 23, height: 23, alignItems: 'center', justifyContent: 'center' }, eyeShape: { width: 18, height: 12, borderWidth: 1.6, borderColor: C.muted, borderRadius: 9, alignItems: 'center', justifyContent: 'center' }, eyePupil: { width: 5, height: 5, borderRadius: 3, backgroundColor: C.muted }, eyeSlash: { position: 'absolute', width: 22, height: 1.6, backgroundColor: C.muted, transform: [{ rotate: '-38deg' }] },
  modalShade: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#10222577' }, authSheet: { backgroundColor: C.paper, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 22, paddingTop: 10, paddingBottom: 24, maxHeight: '92%' }, authFormScroll: { flexShrink: 1 }, authScrollContent: { paddingBottom: 18 }, cartSheet: { maxHeight: '80%' }, sheetHandle: { alignSelf: 'center', width: 39, height: 4, borderRadius: 2, backgroundColor: '#D7DFDF', marginBottom: 18 }, closeButton: { position: 'absolute', right: 20, top: 17, zIndex: 2 }, closeGlyph: { fontSize: 26, color: C.muted, lineHeight: 28 }, authEyebrow: { color: C.teal, fontSize: 8, fontWeight: '800', letterSpacing: 1.3, marginBottom: 7 }, authTitle: { color: C.ink, fontSize: 22, fontWeight: '800', letterSpacing: -0.7, marginBottom: 6 }, modeToggle: { flexDirection: 'row', borderBottomWidth: 1, borderColor: C.line, gap: 21, marginTop: 15, marginBottom: 13 }, modeTab: { paddingVertical: 10, borderBottomWidth: 2, borderBottomColor: 'transparent' }, modeActive: { borderBottomColor: C.teal }, modeText: { color: C.muted, fontWeight: '700', fontSize: 10 }, modeTextActive: { color: C.teal }, input: { height: 46, borderWidth: 1, borderColor: C.line, borderRadius: 12, backgroundColor: '#FBFCFC', paddingHorizontal: 13, color: C.ink, fontSize: 11, marginTop: 10 }, orLine: { flexDirection: 'row', gap: 10, alignItems: 'center', marginTop: 13 }, rule: { height: 1, backgroundColor: C.line, flex: 1 }, orText: { color: '#A6AFB0', fontSize: 8, fontWeight: '800' }, googleButton: { height: 44, borderWidth: 1, borderColor: C.line, borderRadius: 12, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 9, marginTop: 12 }, googleG: { fontSize: 14, fontWeight: '900', color: '#4285F4' }, googleText: { color: C.ink, fontSize: 10, fontWeight: '700' }, authFootnote: { color: '#9AA5A6', fontSize: 8, lineHeight: 13, marginTop: 12, textAlign: 'center' }, sheetTitleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }, cartLine: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderColor: C.line }, quantityControl: { flexDirection: 'row', alignItems: 'center', gap: 11 }, quantityButton: { width: 28, height: 28, borderRadius: 9, backgroundColor: C.mist, alignItems: 'center', justifyContent: 'center' }, quantityText: { color: C.tealDark, fontWeight: '800', fontSize: 13 }, totalRow: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderColor: C.line, marginTop: 12, paddingTop: 13 },
  reportMetrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 9, marginBottom: 10 }, reportMetric: { flexGrow: 1, flexBasis: '46%', backgroundColor: C.paper, borderWidth: 1, borderColor: C.line, borderRadius: 15, padding: 13 }, reportMetricWide: { flexBasis: '100%' }, reportMetricLabel: { color: C.muted, fontSize: 8, fontWeight: '800', letterSpacing: 1 }, reportMetricValue: { color: C.ink, fontSize: 21, fontWeight: '800', marginTop: 7 }, reportMetricHint: { color: C.muted, fontSize: 9, marginTop: 3 }, reportNote: { color: C.muted, backgroundColor: C.mist, borderRadius: 11, padding: 11, fontSize: 9, lineHeight: 14, marginBottom: 13 }, reportFilters: { flexDirection: 'row', gap: 7, paddingBottom: 14 }, reportFilter: { borderRadius: 10, borderWidth: 1, borderColor: C.line, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: C.paper }, reportFilterActive: { backgroundColor: C.teal, borderColor: C.teal }, reportFilterText: { color: C.muted, fontSize: 9, fontWeight: '700' }, reportFilterTextActive: { color: C.paper }, reportRow: { backgroundColor: C.paper, borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 13, marginTop: 8 }, reportRowTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, reportAmount: { color: C.tealDark, fontSize: 14, fontWeight: '800' }, reportContact: { color: C.ink, fontSize: 10, marginTop: 9 }, reportItems: { color: C.muted, fontSize: 10, lineHeight: 15, marginTop: 5 }, reportRowBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }, reportStatus: { color: C.tealDark, backgroundColor: C.mist, borderRadius: 8, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 5, textTransform: 'capitalize', fontSize: 9, fontWeight: '800' }, reportCustomer: { color: C.muted, fontSize: 9 }, activeUsersSheet: { maxHeight: '78%' }, activeUserRow: { backgroundColor: '#FBFCFC', borderWidth: 1, borderColor: C.line, borderRadius: 13, padding: 13, marginBottom: 9 }, activeUserEmail: { color: C.ink, fontSize: 12, fontWeight: '700' }, activeUserPhone: { color: C.tealDark, fontSize: 11, marginTop: 5 }, brandEditor: { backgroundColor: C.paper, borderWidth: 1, borderColor: C.line, borderRadius: 15, padding: 15 }, logoPreview: { width: 86, height: 86, borderRadius: 20, backgroundColor: C.mist, alignItems: 'center', justifyContent: 'center', marginTop: 13 }, logoPreviewImage: { width: 76, height: 76, borderRadius: 16 }, logoPreviewGlyph: { color: C.teal, fontSize: 43, fontWeight: '800' }, clearLogoButton: { alignItems: 'center', padding: 12 },
  adminHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, adminTabs: { flexDirection: 'row', backgroundColor: '#E9EEEE', padding: 4, borderRadius: 12, marginBottom: 14 }, adminTabsWide: { width: 440 }, adminTab: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 9 }, adminTabActive: { backgroundColor: C.paper }, adminTabText: { color: C.muted, fontSize: 10, fontWeight: '700' }, adminTabTextActive: { color: C.teal }, adminActionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }, addServiceButton: { backgroundColor: C.mist, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10 }, adminService: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.paper, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: C.line, marginBottom: 8 }, removeLink: { color: C.red, fontSize: 10, fontWeight: '700' }, deleteLink: { color: '#8F3732', fontSize: 10, fontWeight: '800' }, contactDetail: { color: C.tealDark, fontSize: 9, marginTop: 10 }, statusRow: { flexDirection: 'row', gap: 5, flexWrap: 'wrap', marginTop: 11 }, statusStep: { borderRadius: 8, paddingVertical: 6, paddingHorizontal: 8, backgroundColor: C.canvas }, statusStepOn: { backgroundColor: C.mist }, statusStepText: { color: C.muted, fontSize: 8, fontWeight: '700' }, statusStepTextOn: { color: C.tealDark }, emptyInline: { textAlign: 'center', color: C.muted, fontSize: 11, paddingVertical: 35 }, fieldLabel: { color: C.muted, fontSize: 8, fontWeight: '800', letterSpacing: 1, marginTop: 13 }, textArea: { height: 76, textAlignVertical: 'top', paddingTop: 12 }, selectRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 9 }, selectPill: { paddingHorizontal: 10, paddingVertical: 8, borderWidth: 1, borderColor: C.line, borderRadius: 10 }, selectPillOn: { backgroundColor: C.teal, borderColor: C.teal },
});
