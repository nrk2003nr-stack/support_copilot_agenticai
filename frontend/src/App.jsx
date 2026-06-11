import { BrowserRouter, Routes, Route, Navigate, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { createContext, useContext, useEffect, useState } from 'react'
import {
  ArrowRight,
  BadgeCheck,
  BarChart3,
  Bell,
  Bot,
  Box,
  BrainCircuit,
  Briefcase,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Eye,
  EyeOff,
  Github,
  Home,
  LayoutDashboard,
  Lock,
  LogOut,
  Mail,
  Menu,
  MessageCircle,
  Moon,
  Package,
  Settings,
  Shield,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Sun,
  TicketPlus,
  User,
  Users,
  Wrench,
} from 'lucide-react'
import { Toaster, toast } from 'react-hot-toast'
import { authAPI } from './api/client'
import ChatPage from './pages/ChatPage'
import {
  CustomerDashboard,
  CustomerTickets,
  CreateTicketPage,
  CustomerOrders,
  KnowledgeBasePage,
  CustomerProfile,
  ShopPage,
  CartPage,
  CheckoutPage,
  AgentDashboardPage,
  EscalationQueue,
  AgentAssignedTickets,
  AgentCopilot,
  AgentKnowledgeSuggestions,
  AgentPerformance,
  AdminDashboardPage,
  AdminUsers,
  AdminAllTickets,
  AdminAgents,
  AdminAIConfig,
  AdminTools,
  AdminAnalytics,
  AdminAuditLogs,
  AdminSettings,
} from './RolePages'
import './login.css'

const ThemeContext = createContext(null)

function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => {
    const stored = localStorage.getItem('support-theme')
    if (stored) return stored
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  })

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
    localStorage.setItem('support-theme', theme)
  }, [theme])

  const toggleTheme = () => setTheme(prev => prev === 'dark' ? 'light' : 'dark')

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  )
}

function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) throw new Error('useTheme must be used inside ThemeProvider')
  return context
}

function homeFor(role) {
  if (role === 'admin') return '/admin/dashboard'
  if (role === 'agent') return '/agent/dashboard'
  return '/customer/dashboard'
}

function FloatingChip({ icon, text, className }) {
  return (
    <div className={`floating-chip ${className}`}>
      {icon}
      <span>{text}</span>
    </div>
  )
}

function RoleButton({ active, icon, label, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={active ? 'role-btn active' : 'role-btn'}
    >
      {icon}
      <span>{label}</span>
    </button>
  )
}

function Login({ onAuthed }) {
  const ROLE_DEMOS = {
    customer: 'customer@example.com',
    agent: 'agent@example.com',
    admin: 'admin@example.com',
  }

  const [form, setForm] = useState({
    email: ROLE_DEMOS.customer,
    password: 'password123',
    full_name: 'Test Customer',
    confirm_password: '',
  })

  const [role, setRole] = useState('customer')
  const [isRegister, setIsRegister] = useState(false)
  const [saving, setSaving] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [remember, setRemember] = useState(true)

  const changeRole = (nextRole) => {
    setRole(nextRole)
    setForm(prev => ({
      ...prev,
      email: ROLE_DEMOS[nextRole],
      password: 'password123',
    }))
  }

  const submit = async (event) => {
    event.preventDefault()

    if (isRegister && form.password !== form.confirm_password) {
      toast.error('Passwords do not match')
      return
    }

    setSaving(true)

    try {
      const res = isRegister
        ? await authAPI.register({
            email: form.email,
            password: form.password,
            full_name: form.full_name,
          })
        : await authAPI.login(form.email, form.password)

      localStorage.setItem('access_token', res.data.access_token)
      localStorage.setItem('refresh_token', res.data.refresh_token)

      onAuthed(res.data.user)
      toast.success(isRegister ? 'Customer account created!' : 'Welcome back!')
    } catch (e) {
      toast.error(e.response?.data?.detail || 'Authentication failed')
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="login-shell">
      <section className="login-hero">
        <div className="orb orb-one" />
        <div className="orb orb-two" />
        <div className="orb orb-three" />

        <div className="orbit orbit-one" />
        <div className="orbit orbit-two" />

        <FloatingChip className="chip-ai" icon={<Sparkles size={22} />} text="AI Triage" />
        <FloatingChip className="chip-memory" icon={<Box size={22} />} text="Order Memory" />
        <FloatingChip className="chip-tools" icon={<Wrench size={22} />} text="Tool Calling" />
        <FloatingChip className="chip-refunds" icon={<BadgeCheck size={22} />} text="Smart Refunds" />

        <div className="hero-center">
          <div className="bot-icon">
            <Bot size={42} />
          </div>

          <h1>Support Copilot</h1>

          <p className="hero-subtitle">
            AI-powered customer support, smarter and faster.
          </p>

          <p className="hero-desc">
            Memory that remembers. Tools that act.
            <br />
            Orders in context. Workflows that deliver.
          </p>

          <div className="mini-agent-card">
            <div className="mini-bot-face">
              <Bot size={38} />
            </div>

            <div className="mini-agent-content">
              <div className="mini-bubble">How can I help you today?</div>

              <div className="mini-row">
                <span>Order #78392</span>
                <b className="success-dot">Delivered</b>
              </div>

              <div className="mini-row">
                <span>Customer mood</span>
                <b className="vip-dot">Happy</b>
              </div>
            </div>

            <div className="mini-chart">
              <span />
              <span />
              <span />
              <span />
              <span />
            </div>
          </div>
        </div>

        <div className="hero-trust">
          <ShieldCheck size={18} />
          <span>
            Trusted workspace for faster support, smarter escalation, and grounded ecommerce answers.
          </span>
        </div>
      </section>

      <section className="login-panel-wrap">
        <form onSubmit={submit} className="login-card">
          <div className="login-sparkle">
            <Sparkles size={26} />
          </div>

          <h2>{isRegister ? 'Create customer account' : 'Welcome back'}</h2>
          <p className="login-subtitle">
            {isRegister
              ? 'Register as a customer and start shopping with AI support.'
              : 'Sign in to your role-based workspace.'}
          </p>

          {!isRegister && (
            <div className="role-tabs">
              <RoleButton
                active={role === 'customer'}
                icon={<User size={17} />}
                label="Customer"
                onClick={() => changeRole('customer')}
              />
              <RoleButton
                active={role === 'agent'}
                icon={<Briefcase size={17} />}
                label="Agent"
                onClick={() => changeRole('agent')}
              />
              <RoleButton
                active={role === 'admin'}
                icon={<Shield size={17} />}
                label="Admin"
                onClick={() => changeRole('admin')}
              />
            </div>
          )}

          {isRegister && (
            <>
              <label>Full name</label>
              <div className="input-wrap">
                <User size={19} />
                <input
                  type="text"
                  value={form.full_name}
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                  placeholder="Enter full name"
                  required
                />
              </div>
            </>
          )}

          <label>Email</label>
          <div className="input-wrap">
            <Mail size={19} />
            <input
              type="email"
              value={form.email}
              autoComplete="email"
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="customer@example.com"
              required
            />
          </div>

          <label>Password</label>
          <div className="input-wrap">
            <Lock size={19} />
            <input
              type={showPassword ? 'text' : 'password'}
              value={form.password}
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="Enter password"
              required
            />
            <button
              type="button"
              className="icon-btn"
              onClick={() => setShowPassword(prev => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
            </button>
          </div>

          {isRegister && (
            <>
              <label>Confirm password</label>
              <div className="input-wrap">
                <Lock size={19} />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={form.confirm_password}
                  autoComplete="new-password"
                  onChange={(e) => setForm({ ...form, confirm_password: e.target.value })}
                  placeholder="Confirm password"
                  required
                />
              </div>
            </>
          )}

          {!isRegister && (
            <div className="form-row">
              <label className="remember">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                />
                <span>Remember me</span>
              </label>

              <button type="button" className="link-btn">
                Forgot password?
              </button>
            </div>
          )}

          <button type="submit" className="sign-btn" disabled={saving}>
            <span>{saving ? 'Working...' : isRegister ? 'Create Account' : 'Sign In'}</span>
            <ArrowRight size={22} />
          </button>

          <div className="divider">
            <span />
            <p>or continue with</p>
            <span />
          </div>

          <div className="social-row">
            <button type="button">
              <span className="google-mark">G</span>
              Google
            </button>
            <button type="button">
              <span className="microsoft-mark">▦</span>
              Microsoft
            </button>
            <button type="button">
              <Github size={18} />
              GitHub
            </button>
          </div>

          <p className="register-line">
            {isRegister ? 'Already have an account?' : 'New here?'}{' '}
            <button
              type="button"
              onClick={() => {
                setIsRegister(prev => !prev)
                setRole('customer')
                setForm(prev => ({
                  ...prev,
                  email: ROLE_DEMOS.customer,
                  password: 'password123',
                  confirm_password: '',
                }))
              }}
            >
              {isRegister ? 'Sign in' : 'Register an account'}
            </button>
          </p>

          <div className="demo-box">
            <span>⌁</span>
            <div>
              <strong>{isRegister ? 'Public registration creates customer accounts only' : 'Demo credentials'}</strong>
              <p>
                Email: <b>{ROLE_DEMOS[role]}</b> Password: <b>password123</b>
              </p>
            </div>
          </div>
        </form>
      </section>
    </main>
  )
}

function Protected({ user, roles, children }) {
  if (!user) return <Navigate to="/login" replace />
  if (roles && !roles.includes(user.role)) return <Navigate to={homeFor(user.role)} replace />
  return children
}

const ROLE_LINKS = {
  user: [
    ['Dashboard', '/customer/dashboard'],
    ['Shop', '/customer/shop'],
    ['Cart', '/customer/cart'],
    ['AI Chat', '/chat'],
    ['My Tickets', '/tickets'],
    ['Create Ticket', '/customer/create-ticket'],
    ['Orders', '/customer/orders'],
    ['Knowledge Base', '/customer/knowledge-base'],
    ['Profile', '/customer/profile'],
  ],
  agent: [
    ['Dashboard', '/agent/dashboard'],
    ['Escalation Queue', '/agent/escalations'],
    ['My Assigned Tickets', '/agent/my-tickets'],
    ['AI Assistant', '/agent/assistant'],
    ['Knowledge Suggestions', '/agent/knowledge-suggestions'],
    ['My Performance', '/agent/performance'],
    ['Profile', '/customer/profile'],
  ],
  admin: [
    ['Dashboard', '/admin/dashboard'],
    ['Users', '/admin/users'],
    ['All Tickets', '/admin/tickets'],
    ['Agents', '/admin/agents'],
    ['AI Configuration', '/admin/ai-configuration'],
    ['Knowledge Base', '/admin/knowledge-base'],
    ['Tools', '/admin/tools'],
    ['Analytics', '/admin/analytics'],
    ['Audit Logs', '/admin/audit-logs'],
    ['Settings', '/admin/settings'],
  ],
}

const NAV_ICONS = {
  Dashboard: LayoutDashboard,
  Shop: ShoppingBag,
  Cart: ShoppingCart,
  'AI Chat': MessageCircle,
  'My Tickets': ClipboardList,
  'Create Ticket': TicketPlus,
  Orders: Package,
  'Knowledge Base': BrainCircuit,
  Profile: User,
  'Escalation Queue': ShieldCheck,
  'My Assigned Tickets': ClipboardList,
  'AI Assistant': Bot,
  'Knowledge Suggestions': Sparkles,
  'My Performance': BarChart3,
  Users,
  'All Tickets': ClipboardList,
  Agents: Users,
  'AI Configuration': Bot,
  Tools: Wrench,
  Analytics: BarChart3,
  'Audit Logs': ShieldCheck,
  Settings,
}

function Layout({ user, onLogout, children }) {
  const [open, setOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  const { theme, toggleTheme } = useTheme()
  const links = ROLE_LINKS[user.role] || ROLE_LINKS.user

  const signOut = async () => {
    await onLogout()
    navigate('/login', { replace: true })
  }

  const initials = String(user.full_name || user.email || 'U')
    .split(/[\s@]/)
    .filter(Boolean)
    .slice(0, 2)
    .map(x => x[0])
    .join('')
    .toUpperCase()

  const pageTitle = links.find(([, to]) => to === location.pathname)?.[0] || 'Workspace'
  const roleLabel = user.role === 'admin' ? 'Admin' : user.role === 'agent' ? 'Agent Panel' : 'User Operations'

  const nav = (
    <nav className="space-y-1.5">
      {links.map(([label, to]) => {
        const Icon = NAV_ICONS[label] || Home

        return (
          <NavLink
            key={to}
            to={to}
            onClick={() => setOpen(false)}
            className={({ isActive }) =>
              `group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
                isActive
                  ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300'
                  : 'text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]'
              }`
            }
          >
            <Icon size={18} className="shrink-0" />
            <span className={`truncate transition-opacity duration-200 ${collapsed ? 'md:opacity-0 md:pointer-events-none' : ''}`}>
              {label}
            </span>
          </NavLink>
        )
      })}
    </nav>
  )

  const sidebar = (
    <aside
      className={`${collapsed ? 'md:w-16' : 'md:w-60'} flex h-full flex-col border-r bg-[var(--surface)] transition-[width] duration-200 ease-in-out`}
      style={{ borderColor: 'var(--border)' }}
    >
      <div className="flex h-[60px] items-center gap-2 border-b px-3" style={{ borderColor: 'var(--border)' }}>
        <button
          onClick={() => navigate(homeFor(user.role))}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl lav-gradient text-white">
            <Bot size={18} />
          </span>
          <span className={`font-semibold transition-opacity ${collapsed ? 'md:opacity-0 md:pointer-events-none' : ''}`}>
            Support Copilot
          </span>
        </button>

        <button
          onClick={() => setCollapsed(v => !v)}
          className="hidden rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-muted)] md:block"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4">
        <div className={`mb-4 rounded-full bg-[var(--surface-muted)] px-3 py-1 text-xs font-semibold text-indigo-600 dark:text-indigo-300 ${collapsed ? 'md:px-2 md:text-center' : ''}`}>
          {collapsed ? roleLabel[0] : roleLabel}
        </div>
        {nav}
      </div>

      <div className="border-t p-3" style={{ borderColor: 'var(--border)' }}>
        <div className="flex items-center gap-3 rounded-xl bg-[var(--surface-muted)] p-2">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full lav-gradient text-sm font-bold text-white">
            {initials}
          </span>
          <div className={`min-w-0 flex-1 transition-opacity ${collapsed ? 'md:hidden' : ''}`}>
            <p className="truncate text-sm font-semibold">{user.full_name || user.email}</p>
            <p className="truncate text-xs text-[var(--text-muted)]">{user.email}</p>
          </div>
          <button
            onClick={signOut}
            className={`rounded-lg p-2 text-[var(--text-muted)] hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10 ${collapsed ? 'md:hidden' : ''}`}
            aria-label="Sign out"
          >
            <LogOut size={16} />
          </button>
        </div>
      </div>
    </aside>
  )

  return (
    <div className="app-shell min-h-screen">
      <div className="hidden md:fixed md:inset-y-0 md:left-0 md:z-40 md:block">
        {sidebar}
      </div>

      {open && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            onClick={() => setOpen(false)}
            aria-label="Close menu"
          />
          <div className="relative h-full w-72">{sidebar}</div>
        </div>
      )}

      <div className={`${collapsed ? 'md:pl-16' : 'md:pl-60'} transition-[padding] duration-200`}>
        <header
          className="sticky top-0 z-30 flex h-[60px] items-center justify-between border-b bg-[color-mix(in_srgb,var(--surface)_86%,transparent)] px-4 backdrop-blur-xl md:px-6"
          style={{ borderColor: 'var(--border)' }}
        >
          <div className="flex items-center gap-3">
            <button
              onClick={() => setOpen(true)}
              className="rounded-lg p-2 hover:bg-[var(--surface-muted)] md:hidden"
              aria-label="Open menu"
            >
              <Menu size={18} />
            </button>

            <div>
              <p className="text-xs text-[var(--text-muted)]">Support Copilot</p>
              <h1 className="text-lg font-semibold">{pageTitle}</h1>
            </div>
          </div>

          <div className="relative flex items-center gap-2">
            <button
              onClick={toggleTheme}
              className="rounded-full border p-2 hover:bg-[var(--surface-muted)]"
              style={{ borderColor: 'var(--border)' }}
              aria-label="Toggle dark mode"
            >
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>

            <button
              className="relative rounded-full border p-2 hover:bg-[var(--surface-muted)]"
              style={{ borderColor: 'var(--border)' }}
              aria-label="Notifications"
            >
              <Bell size={18} />
              <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-red-500" />
            </button>

            <button
              onClick={() => setUserMenuOpen(v => !v)}
              className="grid h-9 w-9 place-items-center rounded-full lav-gradient text-sm font-bold text-white"
              aria-label="Open user menu"
            >
              {initials}
            </button>

            {userMenuOpen && (
              <div
                className="absolute right-0 top-12 w-72 rounded-2xl border bg-[var(--surface)] p-4 shadow-xl"
                style={{ borderColor: 'var(--border)' }}
              >
                <div className="mb-3 flex items-center gap-3">
                  <span className="grid h-11 w-11 place-items-center rounded-full lav-gradient font-bold text-white">
                    {initials}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{user.full_name || user.email}</p>
                    <p className="truncate text-xs text-[var(--text-muted)]">{user.email}</p>
                  </div>
                </div>

                <span className="mb-3 inline-flex rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold capitalize text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
                  {user.role}
                </span>

                <button
                  onClick={() => {
                    setUserMenuOpen(false)
                    navigate('/customer/profile')
                  }}
                  className="block w-full rounded-xl px-3 py-2 text-left text-sm hover:bg-[var(--surface-muted)]"
                >
                  Profile
                </button>

                <button
                  onClick={signOut}
                  className="mt-1 block w-full rounded-xl px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10"
                >
                  Sign Out
                </button>
              </div>
            )}
          </div>
        </header>

        <main className="page-enter min-h-[calc(100vh-60px)]">
          {children}
        </main>
      </div>
    </div>
  )
}

export default function App() {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!localStorage.getItem('access_token')) {
      setLoading(false)
      return
    }

    authAPI.me()
      .then(r => setUser(r.data))
      .catch(() => {
        localStorage.removeItem('access_token')
        localStorage.removeItem('refresh_token')
        sessionStorage.clear()
      })
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    const handler = e => setUser(prev => prev ? ({ ...prev, ...(e.detail || {}) }) : prev)
    window.addEventListener('support-profile-updated', handler)
    return () => window.removeEventListener('support-profile-updated', handler)
  }, [])

  const logout = async () => {
    try {
      await authAPI.logout()
    } catch {}

    localStorage.removeItem('access_token')
    localStorage.removeItem('refresh_token')
    localStorage.removeItem('ticket_id')
    sessionStorage.clear()
    setUser(null)
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-gray-500">
        Loading...
      </div>
    )
  }

  return (
    <ThemeProvider>
      <BrowserRouter>
        <Toaster position="top-right" toastOptions={{ duration: 3000 }} />

        <Routes>
          <Route
            path="/login"
            element={user ? <Navigate to={homeFor(user.role)} replace /> : <Login onAuthed={setUser} />}
          />

          <Route
            path="/chat"
            element={
              <Protected user={user} roles={['user', 'agent', 'admin']}>
                <Layout user={user} onLogout={logout}>
                  <ChatPage currentUser={user} />
                </Layout>
              </Protected>
            }
          />

          <Route
            path="/tickets"
            element={
              <Protected user={user} roles={['user']}>
                <Layout user={user} onLogout={logout}>
                  <CustomerTickets user={user} />
                </Layout>
              </Protected>
            }
          />

          <Route
            path="/customer/dashboard"
            element={
              <Protected user={user} roles={['user']}>
                <Layout user={user} onLogout={logout}>
                  <CustomerDashboard user={user} />
                </Layout>
              </Protected>
            }
          />

          <Route
            path="/customer/shop"
            element={
              <Protected user={user} roles={['user']}>
                <Layout user={user} onLogout={logout}>
                  <ShopPage />
                </Layout>
              </Protected>
            }
          />

          <Route
            path="/customer/cart"
            element={
              <Protected user={user} roles={['user']}>
                <Layout user={user} onLogout={logout}>
                  <CartPage />
                </Layout>
              </Protected>
            }
          />

          <Route
            path="/customer/checkout"
            element={
              <Protected user={user} roles={['user']}>
                <Layout user={user} onLogout={logout}>
                  <CheckoutPage user={user} />
                </Layout>
              </Protected>
            }
          />

          <Route
            path="/customer/create-ticket"
            element={
              <Protected user={user} roles={['user']}>
                <Layout user={user} onLogout={logout}>
                  <CreateTicketPage />
                </Layout>
              </Protected>
            }
          />

          <Route
            path="/customer/orders"
            element={
              <Protected user={user} roles={['user']}>
                <Layout user={user} onLogout={logout}>
                  <CustomerOrders />
                </Layout>
              </Protected>
            }
          />

          <Route
            path="/customer/knowledge-base"
            element={
              <Protected user={user} roles={['user']}>
                <Layout user={user} onLogout={logout}>
                  <KnowledgeBasePage role="customer" />
                </Layout>
              </Protected>
            }
          />

          <Route
            path="/customer/profile"
            element={
              <Protected user={user} roles={['user', 'agent', 'admin']}>
                <Layout user={user} onLogout={logout}>
                  <CustomerProfile user={user} />
                </Layout>
              </Protected>
            }
          />

          <Route
            path="/agent/dashboard"
            element={
              <Protected user={user} roles={['agent']}>
                <Layout user={user} onLogout={logout}>
                  <AgentDashboardPage user={user} />
                </Layout>
              </Protected>
            }
          />

          <Route
            path="/agent/escalations"
            element={
              <Protected user={user} roles={['agent']}>
                <Layout user={user} onLogout={logout}>
                  <EscalationQueue user={user} />
                </Layout>
              </Protected>
            }
          />

          <Route
            path="/agent/my-tickets"
            element={
              <Protected user={user} roles={['agent']}>
                <Layout user={user} onLogout={logout}>
                  <AgentAssignedTickets user={user} />
                </Layout>
              </Protected>
            }
          />

          <Route
            path="/agent/assistant"
            element={
              <Protected user={user} roles={['agent']}>
                <Layout user={user} onLogout={logout}>
                  <AgentCopilot />
                </Layout>
              </Protected>
            }
          />

          <Route
            path="/agent/knowledge-suggestions"
            element={
              <Protected user={user} roles={['agent']}>
                <Layout user={user} onLogout={logout}>
                  <AgentKnowledgeSuggestions />
                </Layout>
              </Protected>
            }
          />

          <Route
            path="/agent/performance"
            element={
              <Protected user={user} roles={['agent']}>
                <Layout user={user} onLogout={logout}>
                  <AgentPerformance user={user} />
                </Layout>
              </Protected>
            }
          />

          <Route
            path="/admin/dashboard"
            element={
              <Protected user={user} roles={['admin']}>
                <Layout user={user} onLogout={logout}>
                  <AdminDashboardPage />
                </Layout>
              </Protected>
            }
          />

          <Route
            path="/admin/users"
            element={
              <Protected user={user} roles={['admin']}>
                <Layout user={user} onLogout={logout}>
                  <AdminUsers />
                </Layout>
              </Protected>
            }
          />

          <Route
            path="/admin/tickets"
            element={
              <Protected user={user} roles={['admin']}>
                <Layout user={user} onLogout={logout}>
                  <AdminAllTickets />
                </Layout>
              </Protected>
            }
          />

          <Route
            path="/admin/agents"
            element={
              <Protected user={user} roles={['admin']}>
                <Layout user={user} onLogout={logout}>
                  <AdminAgents />
                </Layout>
              </Protected>
            }
          />

          <Route
            path="/admin/ai-configuration"
            element={
              <Protected user={user} roles={['admin']}>
                <Layout user={user} onLogout={logout}>
                  <AdminAIConfig />
                </Layout>
              </Protected>
            }
          />

          <Route
            path="/admin/knowledge-base"
            element={
              <Protected user={user} roles={['admin']}>
                <Layout user={user} onLogout={logout}>
                  <KnowledgeBasePage role="admin" />
                </Layout>
              </Protected>
            }
          />

          <Route
            path="/admin/tools"
            element={
              <Protected user={user} roles={['admin']}>
                <Layout user={user} onLogout={logout}>
                  <AdminTools />
                </Layout>
              </Protected>
            }
          />

          <Route
            path="/admin/analytics"
            element={
              <Protected user={user} roles={['admin']}>
                <Layout user={user} onLogout={logout}>
                  <AdminAnalytics />
                </Layout>
              </Protected>
            }
          />

          <Route
            path="/admin/audit-logs"
            element={
              <Protected user={user} roles={['admin']}>
                <Layout user={user} onLogout={logout}>
                  <AdminAuditLogs />
                </Layout>
              </Protected>
            }
          />

          <Route
            path="/admin/settings"
            element={
              <Protected user={user} roles={['admin']}>
                <Layout user={user} onLogout={logout}>
                  <AdminSettings />
                </Layout>
              </Protected>
            }
          />

          <Route path="/agent" element={<Navigate to="/agent/dashboard" replace />} />
          <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />

          <Route
            path="/analytics"
            element={
              <Navigate
                to={
                  user?.role === 'admin'
                    ? '/admin/analytics'
                    : user?.role === 'agent'
                    ? '/agent/performance'
                    : '/customer/dashboard'
                }
                replace
              />
            }
          />

          <Route path="*" element={<Navigate to={user ? homeFor(user.role) : '/login'} replace />} />
        </Routes>
      </BrowserRouter>
    </ThemeProvider>
  )
}