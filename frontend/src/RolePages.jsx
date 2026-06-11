import { useEffect, useMemo, useState } from 'react'
import { NavLink, useNavigate, useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { BarChart, Bar, XAxis, YAxis, Tooltip, PieChart, Pie, Cell, ResponsiveContainer, LineChart, Line } from 'recharts'
import { CheckCircle2, FileUp, Sparkles } from 'lucide-react'
import { adminAPI, analyticsAPI, channelsAPI, chatAPI, knowledgeAPI, ordersAPI, ticketsAPI, authAPI } from './api/client'
import FeedbackWidget from './components/FeedbackWidget'
import {
  normalizeOrdersWithDisplayIds,
  getOrderDisplayId,
  getOrderRealId,
} from './utils/orderDisplay'

const statuses = ['all', 'open', 'in_progress', 'pending_agent', 'resolved', 'closed']
const priorities = ['low', 'medium', 'high', 'urgent']
const categories = ['Order Tracking', 'Cancellation', 'Refund', 'Payment Issue', 'Product Issue', 'Account Issue', 'Technical Issue', 'Other']
const chartColors = ['#4F46E5', '#F59E0B', '#10B981', '#EF4444', '#06B6D4']

function cls(...v) { return v.filter(Boolean).join(' ') }
function fmtDate(v) { try { return v ? new Date(v).toLocaleDateString() : '-' } catch { return '-' } }
function normalizeRows(rows) { return (rows || []).map(x => ({ name: x.name ?? x.status ?? x.priority ?? x.channel ?? 'unknown', value: x.value ?? x.count ?? 0 })) }
function statusBadge(status) { return cls('inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold capitalize', status === 'resolved' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : status === 'pending_agent' ? 'border-red-200 bg-red-50 text-red-700' : status === 'in_progress' ? 'border-amber-200 bg-amber-50 text-amber-700' : status === 'closed' ? 'border-slate-200 bg-slate-100 text-[var(--text-muted)]' : 'border-[#E2E8F0] bg-[#EEF2FF] text-[#4F46E5]') }
function priorityBadge(priority) { return cls('inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold capitalize', priority === 'urgent' ? 'border-red-200 bg-red-50 text-red-700' : priority === 'high' ? 'border-amber-200 bg-amber-50 text-amber-700' : priority === 'low' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-cyan-200 bg-cyan-50 text-cyan-700') }

function Page({ title, subtitle, actions, children }) {
  return <div className="max-w-7xl mx-auto p-4 md:p-6 lg:p-8 space-y-6"><div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4"><div><h1 className="text-2xl md:text-3xl font-bold tracking-tight text-[var(--text)]">{title}</h1>{subtitle && <p className="text-sm text-[var(--text-muted)] mt-1.5 max-w-2xl">{subtitle}</p>}</div>{actions && <div className="flex flex-wrap gap-2">{actions}</div>}</div>{children}</div>
}
function Stat({ label, value, hint, color='text-indigo-600' }) { return <div className="lav-card group p-5"><div className="mb-4 h-1.5 w-12 rounded-full lav-gradient" /><p className="text-xs text-[var(--text-muted)] uppercase tracking-wide font-semibold">{label}</p><p className={cls('text-3xl font-bold mt-2', color)}>{value}</p>{hint && <p className="text-xs text-[var(--text-muted)] mt-2">{hint}</p>}</div> }
function Card({ children, className='' }) { return <div className={cls('lav-card p-5', className)}>{children}</div> }
function Empty({ text }) { return <div className="dashboard-card rounded-2xl border border-dashed p-8 text-center text-sm text-[var(--text-muted)]" style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}>{text}</div> }

function useTickets() {
  const [tickets, setTickets] = useState([])
  const [loading, setLoading] = useState(true)
  const load = async () => { setLoading(true); try { const r = await ticketsAPI.getAll(); setTickets(r.data || []) } catch { toast.error('Failed to load tickets') } finally { setLoading(false) } }
  useEffect(() => { load() }, [])
  return { tickets, setTickets, loading, load }
}
function useOrders() {
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)

  const load = async () => {
    try {
      setLoading(true)

      let backendOrders = []

      try {
        const r = await ordersAPI.mine()
        backendOrders = r.data || []
      } catch {
        backendOrders = []
      }

      let localOrders = []

      try {
        localOrders = JSON.parse(localStorage.getItem('support_demo_orders') || '[]')
      } catch {
        localOrders = []
      }

      const mergedOrders = localOrders.length ? localOrders : backendOrders

      setOrders(normalizeOrdersWithDisplayIds(mergedOrders))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  return { orders, loading, load }
}

function TicketCard({ ticket, mode='customer', onUpdated }) {
  const [expanded, setExpanded] = useState(false)
  const [form, setForm] = useState({ status: ticket.status || 'open', priority: ticket.priority || 'medium', resolution_note: ticket.summary || '' })
  const [detail, setDetail] = useState(null)
  const [note, setNote] = useState('')
  const [feedbackDone, setFeedbackDone] = useState(Boolean(ticket.csat_score))
  const isAgentLike = mode === 'agent' || mode === 'admin'
  const isCustomer = mode === 'customer'
  const orderId = ticket.channel_metadata?.order_id

  const loadDetail = async () => {
    try {
      const r = await ticketsAPI.getById(ticket.id)
      setDetail(r.data)
      setFeedbackDone(Boolean(r.data?.csat_score))
    } catch {
      toast.error('Could not load ticket details')
    }
  }

  const toggle = async () => {
    const next = !expanded
    setExpanded(next)
    if (next && !detail) await loadDetail()
  }

  const save = async () => {
    try {
      const r = await ticketsAPI.update(ticket.id, form)
      toast.success('Ticket updated')
      onUpdated?.(r.data)
      await loadDetail()
    } catch {
      toast.error('Update failed')
    }
  }

  const claim = async () => {
    try {
      await ticketsAPI.assign(ticket.id)
      toast.success('Ticket claimed')
      onUpdated?.()
    } catch {
      toast.error('Could not claim ticket')
    }
  }

  const sendReply = async () => {
    if (!note.trim()) return
    try {
      await ticketsAPI.sendMessage(ticket.id, { content: note })
      setNote('')
      await loadDetail()
      toast.success('Reply added')
    } catch {
      toast.error('Reply failed')
    }
  }

  const messages = detail?.messages || []
  const latestBot = [...messages].reverse().find(m => m.role === 'bot')

  return <Card className="ticket-card space-y-4">
    <div className="flex items-start justify-between gap-3">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className={statusBadge(ticket.status)}>{String(ticket.status || 'open').replace('_',' ')}</span>
          <span className={priorityBadge(ticket.priority)}>{ticket.priority || 'medium'}</span>
          <span className="text-xs text-gray-400">#{ticket.id}</span>
          {ticket.category && <span className="text-xs bg-gray-100 rounded-full px-2 py-1">{ticket.category}</span>}
          {orderId && <span className="text-xs bg-blue-50 text-blue-700 rounded-full px-2 py-1">Order #{orderId}</span>}
        </div>
        <h3 className="font-semibold text-[var(--text)]">{ticket.title}</h3>
        <p className="text-xs text-gray-400">Created {fmtDate(ticket.created_at)} · Updated {fmtDate(ticket.updated_at)} · {ticket.message_count ?? messages.length ?? 0} messages</p>
        {latestBot && !expanded && <p className="text-sm text-[var(--text-muted)] line-clamp-2">AI response: {latestBot.content}</p>}
      </div>
      <div className="flex gap-2">
        <button onClick={toggle} className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-100">
          {expanded ? 'Hide conversation' : 'View conversation'}
        </button>
        {mode === 'agent' && !ticket.agent_id && <button onClick={claim} className="rounded-lg bg-indigo-600 text-white px-3 py-2 text-sm">Claim</button>}
      </div>
    </div>

    {expanded && isCustomer && <div className="border-t pt-4 space-y-4">
      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-3">
          <h4 className="font-semibold text-gray-800">Conversation</h4>
          <div className="max-h-[430px] overflow-auto space-y-3 rounded-2xl bg-gray-50 p-4 border">
            {messages.length ? messages.map(m => (
              <div key={m.id} className={cls('max-w-[85%] rounded-2xl px-4 py-3 text-sm shadow-sm', m.role === 'user' ? 'bg-indigo-600 text-white ml-auto' : 'bg-white text-gray-800 border mr-auto')}>
                <p className="text-xs opacity-70 mb-1">{m.role === 'user' ? 'You' : m.role === 'bot' ? 'AI Support' : 'Support Agent'}</p>
                <p className="whitespace-pre-line">{m.content}</p>
              </div>
            )) : <Empty text="Loading conversation..." />}
          </div>
        </div>
        <div className="space-y-3">
          <h4 className="font-semibold text-gray-800">Ticket details</h4>
          <div className="dashboard-card rounded-2xl border bg-white p-4 text-sm text-[var(--text-muted)] space-y-2">
            <p><b>Status:</b> {String(ticket.status || 'open').replace('_',' ')}</p>
            <p><b>Priority:</b> {ticket.priority || 'medium'}</p>
            <p><b>Category:</b> {detail?.category || ticket.category || 'Not selected'}</p>
            <p><b>Linked order:</b> {detail?.channel_metadata?.order_id || orderId ? `#${detail?.channel_metadata?.order_id || orderId}` : 'No order linked'}</p>
            <p><b>Current update:</b> {ticket.status === 'resolved' ? 'This ticket is marked resolved.' : ticket.status === 'pending_agent' ? 'Your issue has been escalated to a support agent.' : 'AI support is reviewing your issue.'}</p>
          </div>
          {ticket.status !== 'resolved' && <div className="rounded-2xl bg-blue-50 border border-blue-100 p-4 text-sm text-blue-800">Need to add more details? Continue from AI Chat or wait for the next support update.</div>}
          {ticket.status === 'resolved' && !feedbackDone && <FeedbackWidget ticketId={ticket.id} onSubmitted={()=>{setFeedbackDone(true); onUpdated?.()}}/>}
          {(feedbackDone || ticket.csat_score) && <div className="bg-green-50 text-green-700 rounded-xl p-3 text-sm">Feedback submitted. Thank you!</div>}
        </div>
      </div>
    </div>}

    {expanded && isAgentLike && <div className="grid lg:grid-cols-3 gap-4 border-t pt-4">
      <div className="space-y-3"><h4 className="font-semibold text-gray-800">Ticket metadata</h4><p className="text-sm text-[var(--text-muted)]">Assigned: {ticket.agent_id ? `Agent #${ticket.agent_id}` : 'Unassigned'}</p><p className="text-sm text-[var(--text-muted)]">Category: {detail?.category || ticket.category || 'Not detected'}</p><p className="text-sm text-[var(--text-muted)]">Order ID: {detail?.channel_metadata?.order_id || orderId || 'N/A'}</p><p className="text-sm text-[var(--text-muted)]">Channel: {ticket.channel || 'web'}</p><p className="text-sm text-[var(--text-muted)]">Messages: {messages.length || ticket.message_count || 0}</p><p className="text-sm text-[var(--text-muted)]">SLA: Expected response within 24 hours</p></div>
      <div className="space-y-3"><h4 className="font-semibold text-gray-800">Full conversation</h4><div className="max-h-96 overflow-auto space-y-2">{messages.length ? messages.map(m => <div key={m.id} className={cls('rounded-xl px-3 py-2 text-sm', m.role === 'user' ? 'bg-indigo-600 text-white ml-8' : m.role === 'agent' ? 'bg-green-50 text-green-900 mr-8' : 'bg-gray-100 text-gray-800 mr-8')}><p className="text-xs opacity-70 mb-1">{m.role}</p>{m.content}</div>) : <Empty text="Loading conversation..." />}</div><div className="flex gap-2"><input value={note} onChange={e=>setNote(e.target.value)} className="flex-1 border rounded-lg px-3 py-2 text-sm" placeholder="Reply or internal note..."/><button onClick={sendReply} className="bg-indigo-600 text-white rounded-lg px-3 text-sm">Send</button></div></div>
      <div className="space-y-3"><h4 className="font-semibold text-gray-800">AI context</h4><p className="text-sm text-[var(--text-muted)]">Summary: {detail?.summary || ticket.summary || 'AI summary will appear after conversation analysis.'}</p><p className="text-sm text-[var(--text-muted)]">Sentiment: {ticket.sentiment_score ?? 'neutral'}</p><p className="text-sm text-[var(--text-muted)]">Escalation reason: {ticket.status === 'pending_agent' ? 'Low confidence or human approval needed' : 'Not escalated'}</p><div className="space-y-2 pt-2"><select value={form.status} onChange={e=>setForm({...form,status:e.target.value})} className="w-full border rounded-lg px-3 py-2 text-sm">{statuses.filter(s=>s!=='all').map(s=><option key={s} value={s}>{s.replace('_',' ')}</option>)}</select><select value={form.priority} onChange={e=>setForm({...form,priority:e.target.value})} className="w-full border rounded-lg px-3 py-2 text-sm">{priorities.map(p=><option key={p} value={p}>{p}</option>)}</select><textarea value={form.resolution_note} onChange={e=>setForm({...form,resolution_note:e.target.value})} className="w-full border rounded-lg px-3 py-2 text-sm" placeholder="Resolution note"/><button onClick={save} className="w-full bg-indigo-600 text-white rounded-lg py-2 text-sm">Save changes</button></div></div>
    </div>}
  </Card>
}

export function CustomerDashboard({ user }) {
  const { tickets } = useTickets(); const { orders } = useOrders(); const nav = useNavigate()
  const open = tickets.filter(t => ['open','in_progress','pending_agent'].includes(t.status)).length
  const resolved = tickets.filter(t => t.status === 'resolved').length
  return <Page title={`Welcome back, ${user?.full_name || 'Customer'}`} subtitle="Your personal self-service support portal." actions={<button onClick={()=>nav('/customer/create-ticket')} className="bg-indigo-600 text-white rounded-xl px-4 py-2 text-sm">Create Ticket</button>}>
    <div className="grid md:grid-cols-4 gap-4"><Stat label="Open tickets" value={open}/><Stat label="Resolved" value={resolved} color="text-green-600"/><Stat label="Pending response" value={tickets.filter(t=>t.status==='pending_agent').length} color="text-amber-600"/><Stat label="Recent orders" value={orders.length}/></div>
    <div className="grid lg:grid-cols-3 gap-5"><Card className="lg:col-span-2"><h2 className="font-semibold mb-3">Recent ticket activity</h2>{tickets.slice(0,3).map(t=><div key={t.id} className="border-t py-3"><div className="flex justify-between"><span className="font-medium">{t.title}</span><span className={statusBadge(t.status)}>{t.status}</span></div><p className="text-xs text-gray-400">Timeline: Created → AI responded → {t.status === 'pending_agent' ? 'Escalated' : 'AI handling'}</p></div>)}{!tickets.length && <Empty text="No tickets yet."/>}</Card><Card><h2 className="font-semibold mb-3">AI Suggestions</h2><div className="space-y-3 text-sm text-[var(--text-muted)]"><p>💡 Your last processing order may need tracking help.</p><p>📌 You recently asked about refund policy.</p><p>🔔 Notifications: ticket updated, refund approved, order shipped.</p></div></Card></div>
    <div className="grid md:grid-cols-5 gap-3">{[['Chat with AI','/chat'],['Create Ticket','/customer/create-ticket'],['Track Order','/customer/orders'],['Request Refund','/chat'],['View My Tickets','/tickets']].map(([l,to])=><button key={l} onClick={()=>nav(to)} className="bg-white border rounded-xl p-4 text-sm font-medium hover:border-indigo-300">{l}</button>)}</div>
  </Page>
}

export function CustomerTickets({ user }) { const { tickets, setTickets, loading, load } = useTickets(); const [status,setStatus]=useState('all'); const list=tickets.filter(t=>status==='all'||t.status===status); return <Page title="My Tickets" subtitle="Only tickets created by your customer account are shown." actions={<button onClick={load} className="border rounded-xl px-4 py-2 text-sm">Refresh</button>}><div className="flex flex-wrap gap-2">{statuses.map(s=><button key={s} onClick={()=>setStatus(s)} className={cls('rounded-full px-4 py-2 text-sm border', status===s?'bg-indigo-600 text-white':'bg-white')}>{s.replace('_',' ')}</button>)}</div>{loading ? <Empty text="Loading tickets..."/> : <div className="space-y-4">{list.map(t=><TicketCard key={t.id} ticket={t} mode="customer" onUpdated={load}/>) }{!list.length && <Empty text="No tickets match this filter."/>}</div>}</Page> }

function getOrderName(order) {
  return order?.product_name || order?.name || 'Selected product'
}

function getOrderAmount(order) {
  return order?.total_price || order?.amount || order?.price || 0
}

function getOrderTracking(order) {
  return order?.tracking_id || 'not generated yet'
}

function getOrderAddress(order) {
  return order?.delivery_address || order?.address || 'N/A'
}

function getOrderEta(order) {
  return order?.delivery_estimate || order?.estimated_delivery || '3-5 business days'
}

function buildGroundedTicketAIResponse({ category, description, selectedOrder }) {
  const desc = String(description || '').toLowerCase()
  const categoryText = String(category || 'Other')

  if (!selectedOrder) {
    return (
      `I reviewed your support request.\n\n` +
      `No order was linked to this ticket.\n\n` +
      `The ticket has been created. Support will review your issue and route it to the correct flow.`
    )
  }

  const displayId = getOrderDisplayId(selectedOrder)
  const productName = getOrderName(selectedOrder)
  const status = selectedOrder.status || 'processing'
  const tracking = getOrderTracking(selectedOrder)
  const eta = getOrderEta(selectedOrder)
  const address = getOrderAddress(selectedOrder)

  const orderText =
    `Linked order: #${displayId} - ${productName}\n` +
    `Current status: ${status}\n` +
    `Tracking ID: ${tracking}\n` +
    `Estimated delivery: ${eta}\n` +
    `Delivery address: ${address}\n`

  if (
    categoryText === 'Order Tracking' ||
    desc.includes('track') ||
    desc.includes('where') ||
    desc.includes('arrival') ||
    desc.includes('delivery') ||
    desc.includes('not delivered')
  ) {
    if (status === 'cancelled') {
      return (
        `I checked your order tracking request.\n\n` +
        `${orderText}\n` +
        `This order is already cancelled, so tracking information is not available and no shipment will be created. ` +
        `If you did not request this cancellation or need refund confirmation, this ticket will be reviewed by support.`
      )
    }

    if (status === 'processing') {
      return (
        `I checked your order tracking request.\n\n` +
        `${orderText}\n` +
        `Your order is still processing. Tracking will be generated only after dispatch. ` +
        `The ticket has been created so support can verify the latest delivery estimate.`
      )
    }

    if (status === 'shipped') {
      return (
        `I checked your order tracking request.\n\n` +
        `${orderText}\n` +
        `Your order has been shipped. Please use the tracking ID above to follow the shipment. ` +
        `The ticket has been created in case you need additional delivery support.`
      )
    }

    if (status === 'delivered') {
      return (
        `I checked your delivery issue.\n\n` +
        `${orderText}\n` +
        `The order is marked as delivered. If you have not received it, this should be handled as a delivery investigation. ` +
        `The ticket has been created so support can verify delivery proof and tracking details.`
      )
    }

    return (
      `I checked your order tracking request.\n\n` +
      `${orderText}\n` +
      `The ticket has been created so support can verify the latest order status.`
    )
  }

  if (categoryText === 'Cancellation' || desc.includes('cancel')) {
    if (status === 'processing') {
      return (
        `I checked your cancellation request.\n\n` +
        `${orderText}\n` +
        `This order is still processing, so cancellation can be requested before shipment. ` +
        `The ticket has been created for cancellation review.`
      )
    }

    return (
      `I checked your cancellation request.\n\n` +
      `${orderText}\n` +
      `This order cannot be cancelled automatically because its current status is "${status}". ` +
      `The ticket has been created for support review.`
    )
  }

  if (
    categoryText === 'Refund' ||
    desc.includes('refund') ||
    desc.includes('return') ||
    desc.includes('money back')
  ) {
    if (status === 'delivered') {
      return (
        `I checked your refund/return request.\n\n` +
        `${orderText}\n` +
        `This order is delivered, so it is eligible for refund or return review. ` +
        `Please keep the product unused and attach invoice/product photos if available.`
      )
    }

    if (status === 'refund_initiated') {
      return (
        `I checked your refund request.\n\n` +
        `${orderText}\n` +
        `A refund request is already initiated for this order. The ticket has been created for status follow-up.`
      )
    }

    return (
      `I checked your refund request.\n\n` +
      `${orderText}\n` +
      `Refunds are normally available after delivery or support validation. ` +
      `The ticket has been created for policy review.`
    )
  }

  if (
    categoryText === 'Product Issue' ||
    desc.includes('damaged') ||
    desc.includes('wrong') ||
    desc.includes('broken') ||
    desc.includes('defective') ||
    desc.includes('different')
  ) {
    return (
      `I checked your product issue.\n\n` +
      `${orderText}\n` +
      `Since you reported a product issue, please keep the product unused and attach a product photo, invoice, or screenshot if available. ` +
      `The ticket has been created for replacement/refund review.`
    )
  }

  if (categoryText === 'Payment Issue') {
    return (
      `I checked your payment issue.\n\n` +
      `${orderText}\n` +
      `The ticket has been created for payment verification. Please attach a transaction ID or payment screenshot if available.`
    )
  }

  return (
    `I reviewed your support request.\n\n` +
    `${orderText}\n` +
    `The ticket has been created and AI triage will route it to the correct support flow.`
  )
}

export function CreateTicketPage() {
  const [searchParams] = useSearchParams()
  const { orders, loading: ordersLoading } = useOrders()
  const initialOrderId = searchParams.get('order_id') || ''
  const [form,setForm]=useState({title:'', category:'Order Tracking', order_id:initialOrderId, priority:'medium', description:'', attachment:''})
  const [saving,setSaving]=useState(false)
  const [created,setCreated]=useState(null)
  const nav=useNavigate()
  const selectedOrder = orders.find(
    o => String(getOrderRealId(o)) === String(form.order_id)
  )
  const createdMessages = created?.messages || []
  const aiResponse = [...createdMessages].reverse().find(m => m.role === 'bot')

  const submit = async (e) => {
    e.preventDefault()

    if (!form.title || !form.description) {
      return toast.error('Subject and description are required')
    }

    setSaving(true)
    setCreated(null)

    try {
      const realOrderId = selectedOrder ? getOrderRealId(selectedOrder) : null
      const displayOrderId = selectedOrder ? getOrderDisplayId(selectedOrder) : null

      const groundedAIResponse = buildGroundedTicketAIResponse({
        category: form.category,
        description: form.description,
        selectedOrder,
      })

      const payload = {
        title: form.title,
        description: form.description,

        initial_message:
          `Category: ${form.category}\n` +
          `Customer selected order: ${displayOrderId ? `#${displayOrderId}` : 'No order selected'}\n` +
          `${selectedOrder ? `Product: ${getOrderName(selectedOrder)}\n` : ''}` +
          `${selectedOrder ? `Order status: ${selectedOrder.status}\n` : ''}` +
          `${selectedOrder ? `Tracking: ${getOrderTracking(selectedOrder)}\n` : ''}` +
          `${selectedOrder ? `Address: ${getOrderAddress(selectedOrder)}\n` : ''}` +
          `\nCustomer issue:\n${form.description}`,

        category: form.category,

        // IMPORTANT:
        // Send the real database ID to backend, not the display ID.
        order_id: realOrderId ? Number(realOrderId) : undefined,

        priority: form.priority,
        channel: 'web',

        // This is useful for frontend display and future backend support.
        channel_metadata: selectedOrder
          ? {
              order_id: realOrderId,
              display_order_id: displayOrderId,
              product_name: getOrderName(selectedOrder),
              status: selectedOrder.status,
              tracking_id: getOrderTracking(selectedOrder),
              delivery_address: getOrderAddress(selectedOrder),
              estimated_delivery: getOrderEta(selectedOrder),
              amount: getOrderAmount(selectedOrder),
            }
          : {},
      }

      const res = await ticketsAPI.create(payload)

      const correctedTicket = {
        ...res.data,
        category: res.data?.category || form.category,
        priority: res.data?.priority || form.priority,
        channel_metadata: {
          ...(res.data?.channel_metadata || {}),
          ...(payload.channel_metadata || {}),
          order_id: realOrderId,
          display_order_id: displayOrderId,
        },
        messages: [
          ...(res.data?.messages || []).filter(m => m.role !== 'bot'),
          {
            id: `local-ai-${Date.now()}`,
            role: 'bot',
            content: groundedAIResponse,
          },
        ],
      }

      setCreated(correctedTicket)
      toast.success('Ticket created. AI triage completed.')
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Could not create ticket')
    } finally {
      setSaving(false)
    }
  }

  const startAnother = () => {
    setCreated(null)
    setForm({title:'', category:'Order Tracking', order_id:'', priority:'medium', description:'', attachment:''})
  }

  return <Page title="Create Support Ticket" subtitle="Create a ticket and see the AI triage response immediately on this page.">
    <div className="grid xl:grid-cols-[minmax(0,1fr)_360px] gap-6 items-start">
      <form onSubmit={submit} className="min-w-0">
        <Card className="ticket-form-card space-y-5">
          <div className="flex items-start gap-3 rounded-2xl border border-[#E2E8F0] bg-gradient-to-r from-[#EEF2FF] via-white to-cyan-50 p-4">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl lav-gradient text-white"><Sparkles size={18} /></div>
            <div>
              <h2 className="font-semibold text-[var(--text)]">AI-assisted ticket intake</h2>
              <p className="text-sm text-[var(--text-muted)]">Link an order when relevant so triage can ground the first response in real ecommerce context.</p>
            </div>
          </div>
          <label className="text-sm font-semibold text-[var(--text)]">Subject</label>
          <input className="lav-input w-full" placeholder="e.g. Order not delivered but status shows delivered" value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/>

          <div className="grid md:grid-cols-3 gap-3">
            <div><label className="text-sm font-semibold text-[var(--text)]">Category</label><select className="lav-input mt-1 w-full" value={form.category} onChange={e=>setForm({...form,category:e.target.value})}>{categories.map(c=><option key={c}>{c}</option>)}</select></div>
            <div><label className="text-sm font-semibold text-[var(--text)]">Select Order / Service</label><select className="lav-input mt-1 w-full" value={form.order_id} onChange={e=>setForm({...form,order_id:e.target.value})}><option value="">No order selected</option>{orders.map(o=><option key={getOrderRealId(o)} value={getOrderRealId(o)}>#{getOrderDisplayId(o)} - {o.product_name || o.name} ({o.status})</option>)}</select></div>
            <div><label className="text-sm font-semibold text-[var(--text)]">Priority</label><select className="lav-input mt-1 w-full capitalize" value={form.priority} onChange={e=>setForm({...form,priority:e.target.value})}>{priorities.map(p=><option key={p}>{p}</option>)}</select></div>
          </div>

          {selectedOrder && <div className="selected-order-box dashboard-card rounded-2xl border border-cyan-200 bg-cyan-50/70 p-4 text-sm">
            <p className="font-semibold text-[var(--text)]">Selected order: #{getOrderDisplayId(selectedOrder)} {selectedOrder.product_name || selectedOrder.name}</p>
            <p className="text-slate-700">Status: {selectedOrder.status} · Tracking: {selectedOrder.tracking_id || 'not generated yet'} · Price: ₹{selectedOrder.total_price || selectedOrder.amount || selectedOrder.price}</p>
            <p className="text-[var(--text-muted)]">Address: {selectedOrder.delivery_address || selectedOrder.address || 'N/A'}</p>
          </div>}

          <label className="text-sm font-semibold text-[var(--text)]">Description</label>
          <textarea rows={7} className="lav-input w-full" placeholder="Explain the problem clearly. The AI will suggest a solution or escalate when needed." value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/>
          <div className="attachment-box flex items-center gap-3 rounded-3xl border border-dashed border-[#E2E8F0] bg-[#EEF2FF]/60 px-5 py-4 text-sm text-[var(--text-muted)]"><div className="grid h-10 w-10 place-items-center rounded-2xl bg-white text-[#4F46E5] shadow-sm"><FileUp size={18} /></div><div><p className="font-medium text-[var(--text)]">Attachment upload area</p><p>Invoice, screenshot, product image, or PDF can be attached when upload wiring is enabled.</p></div></div>
          <div className="ai-triage-box rounded-3xl border border-[#E2E8F0] bg-[#EEF2FF] p-4 text-sm text-[#4F46E5]">AI triage will check duplicate tickets, connect the selected order, estimate urgency, and auto-escalate risky cases.</div>
          <button disabled={saving} className="lav-button inline-flex w-full sm:w-auto items-center justify-center px-5 py-3">{saving?'AI is analyzing...':'Submit Ticket'}</button>
        </Card>
      </form>

      <div className="space-y-5 xl:sticky xl:top-24">
        <Card>
          <h3 className="font-semibold text-[var(--text)] mb-3">Your orders</h3>
          <div className="space-y-2 max-h-96 overflow-auto pr-1">
            {ordersLoading ? <Empty text="Loading orders..."/> : orders.map(o=><button type="button" key={getOrderRealId(o)} onClick={()=>setForm({...form,order_id:String(getOrderRealId(o))})} className={cls('w-full text-left rounded-2xl border p-3 text-sm transition hover:-translate-y-0.5', String(form.order_id)===String(getOrderRealId(o))?'border-indigo-500 bg-indigo-50 shadow-sm shadow-indigo-100':'border-slate-200 hover:border-indigo-200 hover:bg-slate-50')}><div className="flex items-start justify-between gap-3"><p className="font-semibold text-[var(--text)]">#{getOrderDisplayId(o)} {o.product_name || o.name}</p><span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs capitalize text-[var(--text-muted)]">{o.status}</span></div><p className="mt-1 text-[var(--text-muted)]">₹{o.total_price || o.amount || o.price}</p><p className="text-slate-400">Tracking: {o.tracking_id || 'not generated yet'}</p></button>)}
            {!orders.length && !ordersLoading && <Empty text="No orders found. Go to Shop and place a demo order."/>}
          </div>
        </Card>

        {created && <Card className="border-emerald-200 bg-emerald-50">
          <div className="mb-3 flex items-center gap-2 text-emerald-900"><CheckCircle2 size={19} /><h3 className="font-semibold">Ticket Created Successfully</h3></div>
          <div className="grid grid-cols-2 gap-2 text-sm text-emerald-950">
            <p><b>Ticket ID:</b> #{created.id}</p>
            <p><b>Status:</b> {String(created.status).replace('_',' ')}</p>
            <p><b>Priority:</b> {created.priority}</p>
            <p><b>Category:</b> {created.category || form.category}</p>
            <p>
              <b>Linked order:</b>{' '}
              {created.channel_metadata?.display_order_id
                ? `#${created.channel_metadata.display_order_id}`
                : selectedOrder
                  ? `#${getOrderDisplayId(selectedOrder)}`
                  : 'No order linked'}
            </p>            
          </div>
          <div className="mt-4 rounded-2xl bg-white border border-emerald-100 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)] mb-2">AI Response</p>
            <p className="text-sm text-slate-800 whitespace-pre-line">{aiResponse?.content || 'AI triage completed. Your ticket has been created and will be reviewed.'}</p>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button onClick={()=>nav('/tickets')} className="lav-button px-3 py-2">View Conversation</button>
            <button onClick={()=>nav('/chat')} className="lav-button-soft px-3 py-2">Chat With AI</button>
            <button onClick={startAnother} className="lav-button-soft px-3 py-2">Create Another</button>
            <button onClick={()=>nav('/customer/orders')} className="lav-button-soft px-3 py-2">Go to Orders</button>
          </div>
        </Card>}
      </div>
    </div>
  </Page>
}

const demoProducts = [
  {
    product_id: 1,
    name: 'Nova X1 Smartphone',
    category: 'Mobile',
    price: 24999,
    image: 'https://images.unsplash.com/photo-1598327105666-5b89351aff97?w=900&auto=format&fit=crop',
    description: '6.7-inch AMOLED display, 128GB storage, 5G support, and fast charging.',
  },
  {
    product_id: 2,
    name: 'AeroBook Pro Laptop',
    category: 'Laptop',
    price: 58999,
    image: 'https://images.unsplash.com/photo-1496181133206-80ce9b88a853?w=900&auto=format&fit=crop',
    description: 'Lightweight laptop with 16GB RAM, 512GB SSD, and long battery life.',
  },
  {
    product_id: 3,
    name: 'PulsePods Wireless Earbuds',
    category: 'Audio',
    price: 2999,
    image: 'https://images.unsplash.com/photo-1606220945770-b5b6c2c55bf1?w=900&auto=format&fit=crop',
    description: 'Noise cancellation, touch controls, and 30-hour battery backup.',
  },
  {
    product_id: 4,
    name: 'FitTrack Smart Watch',
    category: 'Wearables',
    price: 3499,
    image: 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=900&auto=format&fit=crop',
    description: 'Fitness tracking, heart-rate monitor, Bluetooth calling, and sleep analysis.',
  },
  {
    product_id: 5,
    name: 'UrbanPack Laptop Backpack',
    category: 'Accessories',
    price: 1299,
    image: 'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=900&auto=format&fit=crop',
    description: 'Water-resistant backpack with laptop compartment and organizer pockets.',
  },
  {
    product_id: 6,
    name: 'TypeMax Mechanical Keyboard',
    category: 'Accessories',
    price: 4299,
    image: 'https://images.unsplash.com/photo-1587829741301-dc798b83add3?w=900&auto=format&fit=crop',
    description: 'RGB mechanical keyboard with blue switches and detachable USB-C cable.',
  },
]

function getCartItems() {
  try {
    return JSON.parse(localStorage.getItem('support_cart') || '[]')
  } catch {
    return []
  }
}

function saveCartItems(items) {
  localStorage.setItem('support_cart', JSON.stringify(items))
  window.dispatchEvent(new Event('support-cart-updated'))
}

function cartTotal(items) {
  return items.reduce((sum, item) => sum + Number(item.price || 0) * Number(item.qty || 1), 0)
}

export function ShopPage() {
  const [q, setQ] = useState('')
  const [category, setCategory] = useState('All')
  const nav = useNavigate()

  const categoriesList = ['All', ...new Set(demoProducts.map(p => p.category))]

  const products = demoProducts.filter(p => {
    const text = `${p.name} ${p.category} ${p.description}`.toLowerCase()
    const matchesSearch = text.includes(q.toLowerCase())
    const matchesCategory = category === 'All' || p.category === category
    return matchesSearch && matchesCategory
  })

  const addToCart = product => {
    const items = getCartItems()
    const existing = items.find(i => i.product_id === product.product_id)

    if (existing) {
      existing.qty = Number(existing.qty || 1) + 1
      saveCartItems(items)
    } else {
      saveCartItems([...items, { ...product, qty: 1 }])
    }

    toast.success(`${product.name} added to cart`)
  }

  return (
    <Page
      title="Shop"
      subtitle="Demo ecommerce store connected with the AI support system."
      actions={
        <button
          onClick={() => nav('/customer/cart')}
          className="lav-button"
        >
          View Cart
        </button>
      }
    >
      <Card>
        <div className="grid md:grid-cols-3 gap-3">
          <input
            value={q}
            onChange={e => setQ(e.target.value)}
            className="lav-input md:col-span-2"
            placeholder="Search mobiles, laptops, earbuds, accessories..."
          />
          <select
            value={category}
            onChange={e => setCategory(e.target.value)}
            className="lav-input"
          >
            {categoriesList.map(c => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
      </Card>

      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-5">
        {products.map(product => (
          <Card key={product.product_id} className="product-card overflow-hidden p-4">
            <img
              src={product.image}
              alt={product.name}
              className="w-full h-48 object-cover rounded-2xl mb-4 shadow-lg shadow-slate-200"
            />

            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-bold text-[var(--text)]">{product.name}</h3>
                <p className="text-xs text-[var(--text-muted)]">{product.category}</p>
              </div>
              <span className="font-bold text-indigo-600">₹{product.price}</span>
            </div>

            <p className="text-sm text-[var(--text-muted)] mt-3">{product.description}</p>

            <div className="flex gap-2 mt-4">
              <button
                onClick={() => addToCart(product)}
                className="lav-button"
              >
                Add to cart
              </button>
              <button
                onClick={() => {
                  addToCart(product)
                  nav('/customer/cart')
                }}
                className="lav-button-soft"
              >
                Buy now
              </button>
            </div>
          </Card>
        ))}

        {!products.length && <Empty text="No products found." />}
      </div>
    </Page>
  )
}

export function CartPage() {
  const [items, setItems] = useState(getCartItems())
  const nav = useNavigate()

  useEffect(() => {
    const handler = () => setItems(getCartItems())
    window.addEventListener('support-cart-updated', handler)
    return () => window.removeEventListener('support-cart-updated', handler)
  }, [])

  const updateQty = (productId, qty) => {
    const next = items
      .map(item =>
        item.product_id === productId
          ? { ...item, qty: Math.max(1, Number(qty || 1)) }
          : item
      )
    setItems(next)
    saveCartItems(next)
  }

  const removeItem = productId => {
    const next = items.filter(item => item.product_id !== productId)
    setItems(next)
    saveCartItems(next)
    toast.success('Item removed')
  }

  const clearCart = () => {
    setItems([])
    saveCartItems([])
    toast.success('Cart cleared')
  }

  return (
    <Page
      title="Cart"
      subtitle="Review selected demo products before checkout."
      actions={
        <button
          onClick={() => nav('/customer/shop')}
          className="lav-button-soft"
        >
          Continue Shopping
        </button>
      }
    >
      <div className="grid lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-4">
          {items.map(item => (
            <Card key={item.product_id} className="cart-card">
              <div className="flex gap-4">
                <img
                  src={item.image}
                  alt={item.name}
                  className="w-28 h-24 object-cover rounded-xl"
                />

                <div className="flex-1">
                  <div className="flex justify-between gap-3">
                    <div>
                      <h3 className="font-semibold">{item.name}</h3>
                      <p className="text-sm text-[var(--text-muted)]">{item.category}</p>
                      <p className="text-sm text-[var(--text-muted)] mt-1">₹{item.price}</p>
                    </div>

                    <button
                      onClick={() => removeItem(item.product_id)}
                      className="text-sm font-semibold text-red-600 hover:text-red-700"
                    >
                      Remove
                    </button>
                  </div>

                  <div className="mt-3 flex items-center gap-3">
                    <span className="text-sm text-[var(--text-muted)]">Qty</span>
                    <input
                      type="number"
                      min="1"
                      value={item.qty}
                      onChange={e => updateQty(item.product_id, e.target.value)}
                      className="w-20 rounded-xl border border-[#E2E8F0] px-3 py-2 text-sm outline-none focus:ring-4 focus:ring-indigo-100"
                    />
                  </div>
                </div>
              </div>
            </Card>
          ))}

          {!items.length && <Empty text="Your cart is empty. Go to Shop and add products." />}
        </div>

        <Card className="order-summary h-fit">
          <h2 className="font-semibold text-lg mb-4 text-[var(--text)]">Order Summary</h2>

          <div className="space-y-2 text-sm text-[var(--text-muted)]">
            <div className="flex justify-between">
              <span>Items</span>
              <span>{items.length}</span>
            </div>

            <div className="flex justify-between">
              <span>Subtotal</span>
              <span>₹{cartTotal(items)}</span>
            </div>

            <div className="flex justify-between">
              <span>Delivery</span>
              <span>Free</span>
            </div>

            <div className="border-t border-[#E2E8F0] pt-3 flex justify-between font-bold text-[var(--text)]">
              <span>Total</span>
              <span>₹{cartTotal(items)}</span>
            </div>
          </div>

          <button
            disabled={!items.length}
            onClick={() => nav('/customer/checkout')}
            className="lav-button w-full mt-5 py-3"
          >
            Proceed to Checkout
          </button>

          {items.length > 0 && (
            <button
              onClick={clearCart}
              className="lav-button-soft w-full mt-2 py-3"
            >
              Clear Cart
            </button>
          )}
        </Card>
      </div>
    </Page>
  )
}

export function CheckoutPage({ user }) {
  const [items, setItems] = useState(getCartItems())
  const [placing, setPlacing] = useState(false)
  const [placed, setPlaced] = useState(null)
  const nav = useNavigate()

  const [form, setForm] = useState({
    name: user?.full_name || '',
    email: user?.email || '',
    phone: localStorage.getItem('profile_phone') || '',
    address:
      localStorage.getItem('profile_address') ||
      'Kozhikode, Kerala, 673014',
    payment_method: 'Demo UPI Payment',
  })

  const placeOrder = async e => {
    e.preventDefault()

    if (!items.length) return toast.error('Cart is empty')
    if (!form.address.trim()) return toast.error('Delivery address is required')

    setPlacing(true)

    try {
      /*
        This checkout is designed as demo ecommerce.
        It stores the order locally so every newly registered user can start
        from Order #1 in the UI, instead of showing global database IDs.
      */

      const existingOrders = JSON.parse(
        localStorage.getItem('support_demo_orders') || '[]'
      )

      const createdOrders = items.map((item, index) => {
        const localOrderId = existingOrders.length + index + 1

        return {
          order_id: localOrderId,
          real_order_id: localOrderId,
          display_order_id: localOrderId,
          product_id: item.product_id,
          product_name: item.name,
          category: item.category,
          quantity: item.qty,
          total_price: Number(item.price) * Number(item.qty || 1),
          status: 'processing',
          payment_status: 'paid',
          payment_method: form.payment_method,
          tracking_id: '',
          delivery_address: form.address,
          delivery_estimate: new Date(
            Date.now() + 5 * 24 * 60 * 60 * 1000
          ).toLocaleDateString(),
          created_at: new Date().toISOString(),
        }
      })

      const updatedOrders = [...existingOrders, ...createdOrders]
      localStorage.setItem('support_demo_orders', JSON.stringify(updatedOrders))

      saveCartItems([])
      setItems([])
      setPlaced(createdOrders[0])
      toast.success('Demo order placed successfully')
    } catch {
      toast.error('Could not place order')
    } finally {
      setPlacing(false)
    }
  }

  if (placed) {
    const prompt = `I need help with my order #${placed.display_order_id}. Product: ${placed.product_name}. Current status: ${placed.status}. Tracking ID: not generated yet. Delivery address: ${placed.delivery_address}. Please explain the next step.`

    return (
      <Page
        title="Order Placed Successfully"
        subtitle="Your demo ecommerce order is now connected to AI support."
      >
        <Card className="max-w-2xl mx-auto text-center">
          <div className="mx-auto mb-4 grid h-16 w-16 place-items-center rounded-3xl bg-emerald-50 text-emerald-600 shadow-lg shadow-emerald-100"><CheckCircle2 size={34} /></div>

          <h2 className="text-2xl font-bold mb-2 text-[var(--text)]">
            Order #{placed.display_order_id} created
          </h2>

          <p className="text-[var(--text-muted)]">
            Payment: {placed.payment_status} · Total: ₹{placed.total_price}
          </p>

          <p className="text-[var(--text-muted)]">
            Estimated delivery: {placed.delivery_estimate}
          </p>

          <div className="grid md:grid-cols-3 gap-3 mt-6">
            <button
              onClick={() => nav('/customer/orders')}
              className="lav-button"
            >
              My Orders
            </button>

            <button
              onClick={() =>
                nav(`/customer/create-ticket?order_id=${placed.real_order_id}`)
              }
              className="lav-button-soft"
            >
              Create Ticket
            </button>

            <button
              onClick={() =>
                nav(
                  `/chat?order_id=${placed.real_order_id}&display_order_id=${placed.display_order_id}&prompt=${encodeURIComponent(
                    prompt
                  )}`
                )
              }
              className="lav-button-soft"
            >
              Ask AI
            </button>
          </div>
        </Card>
      </Page>
    )
  }

  return (
    <Page
      title="Checkout"
      subtitle="Demo payment flow for portfolio ecommerce support."
    >
      <div className="grid lg:grid-cols-3 gap-5">
        <form onSubmit={placeOrder} className="lg:col-span-2">
          <Card className="space-y-4">
            <h2 className="font-semibold text-lg">Delivery Details</h2>

            <div className="grid md:grid-cols-2 gap-3">
              <input
                className="lav-input"
                placeholder="Full name"
                value={form.name}
                onChange={e => setForm({ ...form, name: e.target.value })}
              />

              <input
                className="lav-input"
                placeholder="Email"
                value={form.email}
                readOnly
              />
            </div>

            <input
              className="lav-input w-full"
              placeholder="Phone"
              value={form.phone}
              onChange={e => setForm({ ...form, phone: e.target.value })}
            />

            <textarea
              rows={4}
              className="lav-input w-full"
              placeholder="Delivery address"
              value={form.address}
              onChange={e => setForm({ ...form, address: e.target.value })}
            />

            <h2 className="font-semibold text-lg">Demo Payment</h2>

            <select
              className="lav-input w-full"
              value={form.payment_method}
              onChange={e =>
                setForm({ ...form, payment_method: e.target.value })
              }
            >
              <option>Demo UPI Payment</option>
              <option>Demo Card Payment</option>
              <option>Demo Net Banking</option>
              <option>Cash on Delivery</option>
            </select>

            <div className="dashboard-card rounded-2xl border border-[#E2E8F0] bg-[#EEF2FF] text-[#4F46E5] p-4 text-sm">
              This is a demo payment screen. No real money is charged.
            </div>

            <button
              disabled={placing || !items.length}
              className="lav-button px-5 py-3"
            >
              {placing ? 'Placing order...' : 'Place Demo Order'}
            </button>
          </Card>
        </form>

        <Card className="order-summary h-fit">
          <h2 className="font-semibold text-lg mb-4 text-[var(--text)]">Order Summary</h2>

          <div className="space-y-3">
            {items.map(item => (
              <div
                key={item.product_id}
                className="flex justify-between gap-3 text-sm border-b border-[#E2E8F0] pb-2 text-[var(--text-muted)]"
              >
                <span>
                  {item.name} × {item.qty}
                </span>
                <span>₹{Number(item.price) * Number(item.qty || 1)}</span>
              </div>
            ))}

            {!items.length && <Empty text="Cart is empty." />}
          </div>

          <div className="flex justify-between font-bold text-[var(--text)] mt-4">
            <span>Total</span>
            <span>₹{cartTotal(items)}</span>
          </div>
        </Card>
      </div>
    </Page>
  )
}

export function CustomerOrders() {
  const { orders, loading, load } = useOrders()
  const nav = useNavigate()

  return (
    <Page
      title="My Orders"
      subtitle="Orders are connected to AI tools for tracking, cancellation, refunds, and address updates."
      actions={
        <button onClick={load} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50">
          Refresh
        </button>
      }
    >
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {loading ? (
          <Empty text="Loading orders..." />
        ) : (
          orders.map(o => {
            const displayId = getOrderDisplayId(o)
            const realId = getOrderRealId(o)
            const productName = o.product_name || o.name
            const status = o.status || 'processing'
            const tracking = o.tracking_id || 'not generated yet'
            const address = o.delivery_address || o.address || 'N/A'

            const prompt = `I need help with my order #${displayId}. Product: ${productName}. Current status: ${status}. Tracking ID: ${tracking}. Delivery address: ${address}. Please help me understand this order.`

            return (
              <Card key={realId} className="order-card space-y-4">
                <div className="flex justify-between gap-3">
                  <h3 className="font-semibold text-[var(--text)]">
                    #{displayId} {productName}
                  </h3>
                  <span className={statusBadge(status)}>{status}</span>
                </div>

                <p className="text-sm text-[var(--text-muted)]">
                  ₹{o.total_price || o.amount || o.price || '-'} · Tracking:{' '}
                  {tracking}
                </p>

                <p className="text-sm text-[var(--text-muted)]">
                  Payment: {o.payment_status || 'paid'} · Delivery:{' '}
                  {o.delivery_estimate || o.estimated_delivery || '3-5 days'}
                </p>

                <p className="text-sm text-[var(--text-muted)]">
                  Address: {address}
                </p>

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    onClick={() => {
                      localStorage.removeItem('ticket_id')
                      nav(
                        `/chat?order_id=${realId}&display_order_id=${displayId}&prompt=${encodeURIComponent(
                          prompt
                        )}`
                      )
                    }}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                  >
                    Ask AI
                  </button>

                  <button
                    onClick={() =>
                      nav(`/customer/create-ticket?order_id=${realId}`)
                    }
                    className="rounded-xl bg-indigo-600 text-white px-3 py-2 text-sm font-medium shadow-sm transition hover:bg-indigo-700"
                  >
                    Create ticket
                  </button>
                </div>
              </Card>
            )
          })
        )}

        {!orders.length && !loading && (
          <Empty text="No orders found. Go to Shop and place a demo order." />
        )}
      </div>
    </Page>
  )
}

export function KnowledgeBasePage({ role='customer' }) {
  const [kb, setKb] = useState([])
  const [q, setQ] = useState('')
  const [uploading, setUploading] = useState(false)
  const [files, setFiles] = useState([])

  const load = async () => {
    try {
      const r = await knowledgeAPI.list()
      setKb(r.data || [])
    } catch {
      setKb([])
    }
  }

  useEffect(() => { load() }, [])

  const uploadDocs = async () => {
    if (!files.length) {
      toast.error('Choose at least one PDF, DOCX, or text file')
      return
    }
    const formData = new FormData()
    files.forEach(file => formData.append('files', file))
    formData.append('topic', 'support')
    formData.append('product', 'general')
    formData.append('language', 'en')
    formData.append('status', 'approved')

    setUploading(true)
    try {
      const r = await knowledgeAPI.uploadDocuments(formData)
      toast.success(`Uploaded and indexed ${r.data?.count || 0} knowledge chunks`)
      setFiles([])
      await load()
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Document upload failed')
    } finally {
      setUploading(false)
    }
  }

  const askAboutArticle = item => {
    const prompt = `Please explain this knowledge base article in simple words: ${item.question || item.title}. ${item.answer || item.content || ''}`
    window.location.href = `/chat?prompt=${encodeURIComponent(prompt)}`
  }

  const items = kb.filter(k =>
    (k.question || k.title || '').toLowerCase().includes(q.toLowerCase()) ||
    (k.answer || k.content || '').toLowerCase().includes(q.toLowerCase()) ||
    (k.topic || '').toLowerCase().includes(q.toLowerCase())
  )

  return (
    <Page
      title={role === 'admin' ? 'Knowledge Base Management' : 'Knowledge Base'}
      subtitle={role === 'admin' ? 'Upload documents, approve articles, and power RAG-grounded AI answers.' : 'Self-service help center with AI-powered semantic search.'}
    >
      <Card className="knowledge-card space-y-4">
        <input
          value={q}
          onChange={e => setQ(e.target.value)}
          className="lav-input w-full"
          placeholder="Search orders, refunds, payments, account help..."
        />
        <div className="flex flex-wrap gap-2">
          {['Orders', 'Refunds', 'Payments', 'Account', 'Technical Help'].map(c => (
            <button key={c} onClick={() => setQ(c)} className="rounded-full border border-[#E2E8F0] bg-[#EEF2FF] px-3 py-1 text-xs font-semibold text-[#4F46E5]">
              {c}
            </button>
          ))}
        </div>
      </Card>

      {role === 'admin' && (
        <Card className="knowledge-card space-y-4 border-indigo-200/70">
          <div className="flex items-start gap-3">
            <div className="grid h-11 w-11 place-items-center rounded-2xl bg-indigo-50 text-indigo-600">
              <FileUp size={22} />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[var(--text)]">Document Upload for RAG</h2>
              <p className="text-sm text-[var(--text-muted)]">Upload PDF, DOCX, TXT, MD, CSV, or JSON. The backend extracts text, chunks it, stores it as approved knowledge, and embeds it in Chroma when OpenAI is configured.</p>
            </div>
          </div>
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <input
              type="file"
              multiple
              accept=".pdf,.doc,.docx,.txt,.md,.csv,.json"
              onChange={e => setFiles(Array.from(e.target.files || []))}
              className="lav-input flex-1"
            />
            <button onClick={uploadDocs} disabled={uploading} className="lav-button whitespace-nowrap px-5 py-3">
              {uploading ? 'Indexing documents...' : 'Upload & Index'}
            </button>
          </div>
          {files.length > 0 && <p className="text-xs text-[var(--text-muted)]">Selected: {files.map(f => f.name).join(', ')}</p>}
        </Card>
      )}

      <div className="space-y-3">
        {items.map(k => (
          <Card key={k.id} className="knowledge-card">
            <div className="flex justify-between gap-3">
              <div>
                <h3 className="font-semibold text-[var(--text)]">{k.question || k.title}</h3>
                <p className="mt-1 text-xs text-[var(--text-muted)]">{k.topic || 'support'} · {k.product || 'general'} · source: {k.source || 'manual'}</p>
              </div>
              <span className="h-fit rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">{k.status || 'approved'}</span>
            </div>
            <p className="mt-3 text-sm leading-6 text-[var(--text-muted)]">{k.answer || k.content}</p>
            <div className="mt-4 flex flex-wrap gap-2 text-sm">
              <button onClick={() => askAboutArticle(k)} className="lav-button-soft">Ask AI about this</button>
              <button onClick={() => toast.success('Thanks — marked helpful for demo')} className="lav-button-soft">Helpful</button>
              <button onClick={() => toast.success('Thanks — feedback recorded for review')} className="lav-button-soft">Not helpful</button>
            </div>
          </Card>
        ))}
        {!items.length && <Empty text="No articles found." />}
      </div>
    </Page>
  )
}

export function CustomerProfile({ user }) {
  const { tickets } = useTickets()
  const { orders } = useOrders()

  const [profile, setProfile] = useState(() => {
    const saved = localStorage.getItem('support_profile')
    const savedProfile = saved ? JSON.parse(saved) : {}

    return {
      full_name: savedProfile.full_name || user?.full_name || 'Customer',
      email: savedProfile.email || user?.email || '',
      phone: savedProfile.phone || localStorage.getItem('profile_phone') || '',
      address: savedProfile.address || localStorage.getItem('profile_address') || '',
      preferred_language:
        savedProfile.preferred_language || user?.preferred_language || 'en',
      contact: savedProfile.contact || localStorage.getItem('profile_contact') || 'Email',
      refund: savedProfile.refund || localStorage.getItem('profile_refund') || 'Original payment method',
      avatar: savedProfile.avatar || localStorage.getItem('profile_avatar') || '',
      customer_since: savedProfile.customer_since || 'June 2026',
    }
  })

  const [saving, setSaving] = useState(false)

  const initials = (profile.full_name || 'Customer')
    .split(' ')
    .map(part => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  const openTickets = tickets.filter(t =>
    ['open', 'in_progress', 'pending_agent'].includes(t.status)
  ).length
  const resolvedTickets = tickets.filter(t => t.status === 'resolved').length
  const recentIssue = tickets[0]?.category || tickets[0]?.title || 'Order tracking'

  const updateField = (field, value) => {
    setProfile(prev => ({ ...prev, [field]: value }))
  }

  const uploadAvatar = e => {
    const file = e.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = () => {
      const image = reader.result
      setProfile(prev => ({ ...prev, avatar: image }))
      localStorage.setItem('profile_avatar', image)
      toast.success('Profile photo updated')
    }
    reader.readAsDataURL(file)
  }

  const save = async () => {
    setSaving(true)
    try {
      await authAPI.updateMe({
        full_name: profile.full_name,
        preferred_language: profile.preferred_language,
        phone: profile.phone,
        address: profile.address,
        preferred_contact: profile.contact,
        refund_preference: profile.refund,
        avatar_url: profile.avatar,
      })

      localStorage.setItem('profile_phone', profile.phone)
      localStorage.setItem('profile_address', profile.address)
      localStorage.setItem('profile_contact', profile.contact)
      localStorage.setItem('profile_refund', profile.refund)
      localStorage.setItem('profile_avatar', profile.avatar || '')
      localStorage.setItem('support_profile', JSON.stringify(profile))

      window.dispatchEvent(new CustomEvent('support-profile-updated', {
        detail: {
          full_name: profile.full_name,
          preferred_language: profile.preferred_language,
          phone: profile.phone,
          address: profile.address,
          preferred_contact: profile.contact,
          refund_preference: profile.refund,
          avatar_url: profile.avatar,
        }
      }))
      toast.success('Profile updated successfully. Your support preferences were saved.')
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Profile update failed')
    } finally {
      setSaving(false)
    }
  }

  const languageLabel =
    profile.preferred_language === 'ml'
      ? 'Malayalam'
      : profile.preferred_language === 'hi'
        ? 'Hindi'
        : 'English'

  return (
    <Page
      title="Profile"
      subtitle="Manage your account, support preferences, AI memory, and privacy controls."
    >
      <div className="profile-hero relative overflow-hidden rounded-[2rem] border border-indigo-100 bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-500 p-6 text-white shadow-2xl shadow-indigo-100">
        <div className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/15 blur-2xl" />
        <div className="absolute -bottom-20 left-1/2 h-56 w-56 rounded-full bg-cyan-200/20 blur-2xl" />

        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <div className="flex flex-col items-center gap-3">
              <div className="grid h-28 w-28 place-items-center overflow-hidden rounded-[2rem] border-4 border-white/40 bg-white/15 text-4xl font-black shadow-xl">
                {profile.avatar ? (
                  <img
                    src={profile.avatar}
                    alt="Customer profile"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  initials
                )}
              </div>

              <label className="cursor-pointer rounded-full bg-white/95 px-4 py-2 text-xs font-bold text-indigo-700 shadow-lg transition hover:bg-white">
                Change photo
                <input type="file" accept="image/*" hidden onChange={uploadAvatar} />
              </label>
            </div>

            <div>
              <span className="inline-flex rounded-full bg-white/15 px-3 py-1 text-xs font-semibold ring-1 ring-white/25">
                AI-powered customer profile
              </span>
              <h2 className="mt-3 text-3xl font-black tracking-tight">
                {profile.full_name || 'Customer'}
              </h2>
              <p className="mt-1 text-sm text-indigo-50">{profile.email}</p>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-indigo-50/90">
                This profile helps the support copilot personalize order tracking,
                refund guidance, escalation behavior, and ticket responses.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:min-w-[520px]">
            <div className="rounded-2xl bg-white/15 p-4 ring-1 ring-white/20 backdrop-blur">
              <p className="text-2xl font-black">{orders.length}</p>
              <p className="text-xs text-indigo-50">Total orders</p>
            </div>
            <div className="rounded-2xl bg-white/15 p-4 ring-1 ring-white/20 backdrop-blur">
              <p className="text-2xl font-black">{openTickets}</p>
              <p className="text-xs text-indigo-50">Open tickets</p>
            </div>
            <div className="rounded-2xl bg-white/15 p-4 ring-1 ring-white/20 backdrop-blur">
              <p className="text-2xl font-black">{resolvedTickets}</p>
              <p className="text-xs text-indigo-50">Resolved</p>
            </div>
            <div className="rounded-2xl bg-white/15 p-4 ring-1 ring-white/20 backdrop-blur">
              <p className="text-lg font-black">{profile.contact}</p>
              <p className="text-xs text-indigo-50">Preferred support</p>
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="profile-card space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-[var(--text)]">👤 Account Details</h2>
              <p className="text-xs text-[var(--text-muted)]">Editable customer information</p>
            </div>
            <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
              Active
            </span>
          </div>

          <div>
            <label className="text-sm font-semibold text-[var(--text)]">Name</label>
            <input
              className="lav-input mt-1 w-full"
              value={profile.full_name}
              onChange={e => updateField('full_name', e.target.value)}
              placeholder="Full name"
            />
          </div>

          <div>
            <label className="text-sm font-semibold text-[var(--text)]">Email</label>
            <input
              className="lav-input mt-1 w-full bg-[#EEF2FF]/70"
              value={profile.email}
              readOnly
            />
          </div>

          <div>
            <label className="text-sm font-semibold text-[var(--text)]">Phone</label>
            <input
              className="lav-input mt-1 w-full"
              value={profile.phone}
              onChange={e => updateField('phone', e.target.value)}
              placeholder="Phone number"
            />
          </div>

          <div>
            <label className="text-sm font-semibold text-[var(--text)]">Delivery Address</label>
            <textarea
              className="lav-input mt-1 w-full"
              rows={4}
              value={profile.address}
              onChange={e => updateField('address', e.target.value)}
              placeholder="Default delivery address"
            />
          </div>

          <button onClick={save} disabled={saving} className="lav-button w-full py-3">
            {saving ? 'Saving profile...' : 'Save profile'}
          </button>
        </Card>

        <Card className="profile-card space-y-4">
          <div>
            <h2 className="text-lg font-bold text-[var(--text)]">⚙️ Support Preferences</h2>
            <p className="text-xs text-[var(--text-muted)]">Controls how the AI support flow responds</p>
          </div>

          <div>
            <label className="text-sm font-semibold text-[var(--text)]">Preferred language</label>
            <select
              className="lav-input mt-1 w-full"
              value={profile.preferred_language}
              onChange={e => updateField('preferred_language', e.target.value)}
            >
              <option value="en">English</option>
              <option value="ml">Malayalam</option>
              <option value="hi">Hindi</option>
            </select>
          </div>

          <div>
            <label className="text-sm font-semibold text-[var(--text)]">Preferred contact</label>
            <select
              className="lav-input mt-1 w-full"
              value={profile.contact}
              onChange={e => updateField('contact', e.target.value)}
            >
              <option>Email</option>
              <option>Phone</option>
              <option>WhatsApp</option>
            </select>
          </div>

          <div>
            <label className="text-sm font-semibold text-[var(--text)]">Refund preference</label>
            <select
              className="lav-input mt-1 w-full"
              value={profile.refund}
              onChange={e => updateField('refund', e.target.value)}
            >
              <option>Original payment method</option>
              <option>Store credit</option>
              <option>Bank transfer</option>
            </select>
          </div>

          <button className="lav-button-soft w-full py-3">
            Change password
          </button>

          <div className="rounded-3xl border border-indigo-100 bg-indigo-50/70 p-4 text-sm text-[#475569]">
            <h3 className="mb-2 font-bold text-[var(--text)]">Support Behavior</h3>
            <p><b>Risk level:</b> Normal</p>
            <p><b>Last sentiment:</b> Concerned</p>
            <p><b>Escalation rule:</b> Agent review for high-value or repeated issues</p>
            <p><b>Most used tool:</b> Order tracking</p>
          </div>
        </Card>

        <Card className="profile-card space-y-4">
          <div>
            <h2 className="text-lg font-bold text-[var(--text)]">🧠 AI Memory & Privacy</h2>
            <p className="text-xs text-[var(--text-muted)]">Demo memory used for personalized support replies</p>
          </div>

          <div className="flex flex-wrap gap-2">
            <span className="rounded-full bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-700 ring-1 ring-indigo-100">
              Language: {languageLabel}
            </span>
            <span className="rounded-full bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-700 ring-1 ring-indigo-100">
              Contact: {profile.contact}
            </span>
            <span className="rounded-full bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-700 ring-1 ring-indigo-100">
              Refund: {profile.refund}
            </span>
            <span className="rounded-full bg-cyan-50 px-3 py-2 text-xs font-bold text-cyan-700 ring-1 ring-cyan-100">
              Frequent issue: {recentIssue}
            </span>
            <span className="rounded-full bg-amber-50 px-3 py-2 text-xs font-bold text-amber-700 ring-1 ring-amber-100">
              Tone: Clear and helpful
            </span>
          </div>

          <div className="rounded-3xl border border-[#E2E8F0] bg-white p-4 text-sm text-[var(--text-muted)]">
            <h3 className="mb-2 font-bold text-[var(--text)]">AI Personalization Insight</h3>
            <p>
              The copilot will prioritize selected order status, delivery address,
              refund eligibility, ticket history, and preferred contact method when
              answering this customer.
            </p>
          </div>

          <div className="grid gap-2">
            <button
              onClick={async () => {
                localStorage.removeItem('support_profile')
                localStorage.removeItem('profile_avatar')
                try { await chatAPI.clearMemory() } catch {}
                toast.success('AI memory cleared for this customer')
              }}
              className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700 hover:bg-red-100"
            >
              Clear AI memory
            </button>
            <button
              onClick={() => toast.success('Support data export prepared for demo')}
              className="lav-button-soft py-3"
            >
              Export support data
            </button>
          </div>
        </Card>
      </div>
    </Page>
  )
}

export function AgentDashboardPage({ user }) { const { tickets, load } = useTickets(); const unassigned=tickets.filter(t=>!t.agent_id && ['open','pending_agent'].includes(t.status)); const mine=tickets.filter(t=>t.agent_id===user?.id); return <Page title="Agent Dashboard" subtitle="Escalated, high-risk, low-confidence, and manual review cases only." actions={<button onClick={load} className="border rounded-xl px-4 py-2 text-sm">Refresh</button>}><div className="grid md:grid-cols-5 gap-4"><Stat label="New escalations" value={unassigned.length} color="text-orange-600"/><Stat label="My open tickets" value={mine.filter(t=>t.status!=='resolved').length}/><Stat label="Urgent" value={tickets.filter(t=>t.priority==='urgent').length} color="text-red-600"/><Stat label="SLA risk" value={tickets.filter(t=>t.sla_breached).length} color="text-red-600"/><Stat label="Resolved today" value={mine.filter(t=>t.status==='resolved').length} color="text-green-600"/></div><Card><h2 className="font-semibold mb-3">AI daily summary</h2><p className="text-sm text-[var(--text-muted)]">You have {unassigned.length} unassigned escalations. Suggested next ticket: highest urgency refund/cancellation issue.</p></Card><div className="space-y-3"><h2 className="font-semibold">Priority Queue</h2>{unassigned.map(t=><TicketCard key={t.id} ticket={t} mode="agent" onUpdated={load}/>)}{!unassigned.length && <Empty text="No unassigned escalations."/>}</div></Page> }
export function EscalationQueue({ user }) { const {tickets,load}=useTickets(); const escalated=tickets.filter(t=>!t.agent_id && (t.status==='pending_agent'||t.status==='open')); return <Page title="Escalation Queue" subtitle="Tickets AI could not safely resolve."><div className="grid md:grid-cols-5 gap-2">{['priority','category','sentiment','SLA risk','channel'].map(f=><input key={f} className="border rounded-xl px-3 py-2 text-sm" placeholder={`Filter by ${f}`}/>)}</div><div className="space-y-3">{escalated.map(t=><TicketCard key={t.id} ticket={t} mode="agent" onUpdated={load}/>)}{!escalated.length && <Empty text="No escalated tickets."/>}</div></Page> }
export function AgentAssignedTickets({ user }) { const {tickets,load}=useTickets(); const mine=tickets.filter(t=>t.agent_id===user?.id); return <Page title="My Assigned Tickets" subtitle="Claimed tickets with SLA, AI suggestions, replies, notes, and resolution controls."><div className="space-y-3">{mine.map(t=><TicketCard key={t.id} ticket={t} mode="agent" onUpdated={load}/>)}{!mine.length && <Empty text="No assigned tickets yet."/>}</div></Page> }
export function AgentCopilot() { const [input,setInput]=useState(''); const [messages,setMessages]=useState([{role:'assistant',content:'I am your internal Agent Copilot. Ask me to summarize a ticket, draft a reply, find policy, or generate a resolution note.'}]); const send=()=>{ if(!input.trim()) return; setMessages([...messages,{role:'user',content:input},{role:'assistant',content:'Suggested professional reply: I understand the concern. I will verify the order details and provide the safest next step based on policy. Tone options: professional, apologetic, short, detailed.'}]); setInput('')}; return <Page title="Agent AI Assistant" subtitle="Internal assistant for human agents, different from customer chat."><Card className="h-[65vh] flex flex-col"><div className="flex-1 overflow-auto space-y-3">{messages.map((m,i)=><div key={i} className={cls('max-w-2xl rounded-2xl px-4 py-3 text-sm',m.role==='user'?'ml-auto bg-indigo-600 text-white':'bg-gray-100')}>{m.content}</div>)}</div><div className="flex gap-2 pt-3"><input value={input} onChange={e=>setInput(e.target.value)} className="flex-1 border rounded-xl px-4 py-3" placeholder="Summarize ticket #2, suggest reply, find refund policy..."/><button onClick={send} className="bg-indigo-600 text-white rounded-xl px-5">Send</button></div></Card></Page> }
export function AgentKnowledgeSuggestions() { return <Page title="Knowledge Suggestions" subtitle="Convert resolved tickets into improved knowledge articles."><div className="grid lg:grid-cols-2 gap-5"><Card><h2 className="font-semibold mb-3">Submit suggestion</h2><input className="w-full border rounded-xl px-4 py-3 mb-3" placeholder="Article title"/><textarea className="w-full border rounded-xl px-4 py-3" rows={6} placeholder="Suggested content"/><button className="mt-3 bg-indigo-600 text-white rounded-xl px-4 py-2">Submit for admin approval</button></Card><Card><h2 className="font-semibold mb-3">AI Draft from resolution</h2><p className="text-sm text-[var(--text-muted)]">AI can convert resolved tickets into KB article drafts, detect outdated articles, and assign a quality score.</p></Card></div></Page> }
export function AgentPerformance({ user }) { const {tickets}=useTickets(); const mine=tickets.filter(t=>t.agent_id===user?.id); return <Page title="My Performance" subtitle="Agent-specific analytics only."><div className="grid md:grid-cols-6 gap-4"><Stat label="Resolved by me" value={mine.filter(t=>t.status==='resolved').length}/><Stat label="First response" value="12m"/><Stat label="Resolution time" value="4h"/><Stat label="CSAT" value="4.7/5"/><Stat label="Reopened" value="0"/><Stat label="SLA breaches" value={mine.filter(t=>t.sla_breached).length}/></div><Card><h2 className="font-semibold mb-3">Improvement suggestions</h2><p className="text-sm text-[var(--text-muted)]">Use AI reply suggestions for refund cases and add clearer resolution notes for reusable knowledge base articles.</p></Card></Page> }

export function AdminDashboardPage() { const [users,setUsers]=useState([]); const {tickets}=useTickets(); useEffect(()=>{adminAPI.users().then(r=>setUsers(r.data||[])).catch(()=>{})},[]); return <Page title="Admin Dashboard" subtitle="System-level control center for the entire support platform."><div className="grid md:grid-cols-5 gap-4"><Stat label="Total users" value={users.length}/><Stat label="Customers" value={users.filter(u=>u.role==='user').length}/><Stat label="Agents" value={users.filter(u=>u.role==='agent').length}/><Stat label="Tickets" value={tickets.length}/><Stat label="AI resolution rate" value="72%"/></div><div className="grid lg:grid-cols-3 gap-5"><Card><h2 className="font-semibold mb-3">System health</h2><p className="text-sm text-green-600">API online · DB connected · Tool calling enabled</p></Card><Card><h2 className="font-semibold mb-3">Risk alerts</h2><p className="text-sm text-[var(--text-muted)]">Refund complaints increased today. Agent queue has pending escalations.</p></Card><Card><h2 className="font-semibold mb-3">AI performance</h2><p className="text-sm text-[var(--text-muted)]">Confidence is stable. Most escalations are cancellation/refund related.</p></Card></div></Page> }
export function AdminUsers() { const [users,setUsers]=useState([]); const [form,setForm]=useState({full_name:'',email:'',password:'password123',role:'agent'}); const load=()=>adminAPI.users().then(r=>setUsers(r.data||[])).catch(()=>toast.error('Failed to load users')); useEffect(()=>{load()},[]); const create=async(e)=>{e.preventDefault(); try{await adminAPI.createUser(form); toast.success('User created'); setForm({...form,full_name:'',email:''}); load()}catch{toast.error('Could not create user')}}; const toggle=async(u)=>{try{await adminAPI.updateUser(u.id,{is_active:!u.is_active}); load()}catch{toast.error('Update failed')}}; return <Page title="User Management" subtitle="Public register creates customers only. Agent/Admin accounts are created here."><div className="grid lg:grid-cols-3 gap-5"><Card><h2 className="font-semibold mb-3">Create Agent/Admin</h2><form onSubmit={create} className="space-y-3"><input className="w-full border rounded-xl px-4 py-3" placeholder="Full name" value={form.full_name} onChange={e=>setForm({...form,full_name:e.target.value})}/><input className="w-full border rounded-xl px-4 py-3" placeholder="Email" value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/><input className="w-full border rounded-xl px-4 py-3" placeholder="Password" value={form.password} onChange={e=>setForm({...form,password:e.target.value})}/><select className="w-full border rounded-xl px-4 py-3" value={form.role} onChange={e=>setForm({...form,role:e.target.value})}><option value="agent">Agent</option><option value="admin">Admin</option></select><button className="bg-indigo-600 text-white rounded-xl px-4 py-2">Create user</button></form></Card><Card className="lg:col-span-2"><h2 className="font-semibold mb-3">Users</h2><div className="overflow-auto"><table className="w-full text-sm"><thead className="text-left text-[var(--text-muted)]"><tr><th>Email</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead><tbody>{users.map(u=><tr key={u.id} className="border-t"><td className="py-3">{u.email}</td><td>{u.role}</td><td>{u.is_active?'Active':'Disabled'}</td><td><button onClick={()=>toggle(u)} className="text-indigo-600">{u.is_active?'Disable':'Enable'}</button></td></tr>)}</tbody></table></div></Card></div></Page> }
export function AdminAllTickets() { const {tickets,load}=useTickets(); return <Page title="All Tickets" subtitle="Admin-level ticket monitoring with audit, assignment, SLA, and override controls."><div className="grid md:grid-cols-6 gap-2">{['customer','ticket ID','order ID','agent','date range','SLA'].map(f=><input key={f} className="border rounded-xl px-3 py-2 text-sm" placeholder={`Search ${f}`}/>)}</div><div className="space-y-3">{tickets.map(t=><TicketCard key={t.id} ticket={t} mode="admin" onUpdated={load}/>)}{!tickets.length && <Empty text="No tickets."/>}</div></Page> }
export function AdminAgents() { const [users,setUsers]=useState([]); useEffect(()=>{adminAPI.users().then(r=>setUsers((r.data||[]).filter(u=>u.role==='agent'))).catch(()=>{})},[]); return <Page title="Agent Management" subtitle="Agent status, workload, skill-based routing, and permissions."><div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">{users.map(a=><Card key={a.id}><div className="flex justify-between"><h3 className="font-semibold">{a.full_name}</h3><span className="text-green-600 text-sm">online</span></div><p className="text-sm text-[var(--text-muted)]">{a.email}</p><p className="text-sm text-[var(--text-muted)] mt-3">Skills: billing, technical, refund</p><p className="text-sm text-[var(--text-muted)]">Workload: balanced · CSAT: 4.7/5</p><button className="mt-3 border rounded-lg px-3 py-2 text-sm">Manage permissions</button></Card>)}{!users.length && <Empty text="No agents found."/>}</div></Page> }
export function AdminAIConfig() { return <Page title="AI Configuration" subtitle="Prompt, model, memory, RAG, tool-calling, and escalation safety controls."><div className="grid lg:grid-cols-2 gap-5"><Card className="space-y-3"><label className="text-sm font-medium">AI Model</label><select className="w-full border rounded-xl px-4 py-3"><option>GPT / OpenAI primary</option><option>Local fallback model</option></select><label className="text-sm font-medium">System Prompt</label><textarea rows={7} className="w-full border rounded-xl px-4 py-3" defaultValue="You are an agentic AI support assistant. Use tools safely, cite knowledge, and escalate risky cases."/><label className="text-sm font-medium">Confidence threshold: 60% escalate / 85% auto-resolve</label><input type="range" min="0" max="100" defaultValue="60" className="w-full"/></Card><Card><h2 className="font-semibold mb-3">Safety rules</h2>{['Do not approve refunds above limit','Do not reveal private data','Escalate angry customers','Use RAG citations for policy answers','Fallback model if primary fails'].map(x=><label key={x} className="flex gap-2 text-sm text-[var(--text-muted)] py-2"><input type="checkbox" defaultChecked/> {x}</label>)}<button className="mt-4 bg-indigo-600 text-white rounded-xl px-4 py-2">Save AI Configuration</button></Card></div></Page> }
export function AdminTools() { const tools=['check_order_status','cancel_order','request_refund','update_delivery_address','create_ticket','escalate_ticket','send_email_notification']; return <Page title="Tool Management" subtitle="Control and monitor backend tools the AI can use."><div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">{tools.map(t=><Card key={t}><div className="flex justify-between"><h3 className="font-semibold">{t}</h3><span className="text-green-600 text-sm">Enabled</span></div><p className="text-sm text-[var(--text-muted)] mt-2">Safe mode, execution logs, approval rules, failure monitoring.</p><button className="mt-3 border rounded-lg px-3 py-2 text-sm">Test tool</button></Card>)}</div><Card><h2 className="font-semibold mb-3">Tool approval rules</h2><p className="text-sm text-[var(--text-muted)]">Refund above ₹5000 requires human approval. Cancellation allowed only if order status is processing. Sensitive actions are logged in audit logs.</p></Card></Page> }
export function AdminAnalytics() { const [data,setData]=useState(null),[byStatus,setByStatus]=useState([]),[byPriority,setByPriority]=useState([]),[channels,setChannels]=useState([]); useEffect(()=>{Promise.all([analyticsAPI.overview(),analyticsAPI.byStatus(),analyticsAPI.byPriority(),analyticsAPI.channelMix()]).then(([o,s,p,c])=>{setData(o.data);setByStatus(normalizeRows(s.data));setByPriority(normalizeRows(p.data));setChannels(normalizeRows(c.data))}).catch(()=>{})},[]); const trend=[{name:'Mon',value:4},{name:'Tue',value:7},{name:'Wed',value:5},{name:'Thu',value:9},{name:'Fri',value:6}]; if(!data) return <Page title="System Analytics"><Empty text="Loading analytics..."/></Page>; return <Page title="System Analytics" subtitle="Platform-level analytics, date filters, export, AI insights, and prediction."><div className="grid md:grid-cols-6 gap-4"><Stat label="Total tickets" value={data.total_tickets}/><Stat label="Resolution rate" value={`${data.resolution_rate}%`}/><Stat label="Avg CSAT" value={`${data.avg_csat_rating}/5`}/><Stat label="Escalation rate" value={`${data.escalation_rate}%`}/><Stat label="Reopen rate" value={`${data.reopen_rate||0}%`}/><Stat label="SLA breaches" value={data.sla_breaches||0}/></div><div className="grid lg:grid-cols-3 gap-5"><Card><h2 className="font-semibold mb-3">Ticket volume trend</h2><ResponsiveContainer width="100%" height={220}><LineChart data={trend}><XAxis dataKey="name"/><YAxis/><Tooltip/><Line dataKey="value" stroke="#4f46e5"/></LineChart></ResponsiveContainer></Card><Card><h2 className="font-semibold mb-3">Tickets by status</h2><ResponsiveContainer width="100%" height={220}><BarChart data={byStatus}><XAxis dataKey="name"/><YAxis/><Tooltip/><Bar dataKey="value" fill="#4f46e5"/></BarChart></ResponsiveContainer></Card><Card><h2 className="font-semibold mb-3">Priority mix</h2><ResponsiveContainer width="100%" height={220}><PieChart><Pie data={byPriority} dataKey="value" nameKey="name" label>{byPriority.map((_,i)=><Cell key={i} fill={chartColors[i%chartColors.length]}/>)}</Pie><Tooltip/></PieChart></ResponsiveContainer></Card></div><Card><h2 className="font-semibold mb-3">AI business insights</h2><p className="text-sm text-[var(--text-muted)]">Refund complaints increased by 30%. Most escalations come from cancellation requests. Predicted tomorrow volume: medium. Likely SLA breaches: low.</p><p className="text-sm text-[var(--text-muted)] mt-2">Channel mix: {channels.map(c=>`${c.name}: ${c.value}`).join(', ')}</p></Card></Page> }
export function AdminAuditLogs() { const logs=['User login','Ticket created','AI replied','Tool called: request_refund','Ticket escalated','Agent resolved ticket','Admin changed AI settings','Knowledge article updated']; return <Page title="Audit Logs" subtitle="Track every important action and tool call."><Card><div className="grid md:grid-cols-4 gap-2 mb-4"><input className="border rounded-xl px-3 py-2 text-sm" placeholder="Filter user"/><input className="border rounded-xl px-3 py-2 text-sm" placeholder="Action"/><input className="border rounded-xl px-3 py-2 text-sm" placeholder="Date"/><button className="border rounded-xl px-3 py-2 text-sm">Export logs</button></div>{logs.map((l,i)=><div key={i} className="border-t py-3 text-sm flex justify-between"><span>{l}</span><span className="text-gray-400">success · {new Date().toLocaleString()}</span></div>)}</Card></Page> }
export function AdminSettings() { return <Page title="System Settings" subtitle="Global app settings, SLA, notifications, channels, backup, API keys."><div className="grid lg:grid-cols-2 gap-5"><Card className="space-y-3"><input className="w-full border rounded-xl px-4 py-3" defaultValue="Support Copilot"/><input className="w-full border rounded-xl px-4 py-3" defaultValue="support@example.com"/><input className="w-full border rounded-xl px-4 py-3" defaultValue="9 AM - 6 PM"/><button className="bg-indigo-600 text-white rounded-xl px-4 py-2">Save settings</button></Card><Card><h2 className="font-semibold mb-3">Environment health</h2><p className="text-sm text-green-600">API healthy · Database healthy · Backups enabled · Maintenance mode off</p></Card></div></Page> }
