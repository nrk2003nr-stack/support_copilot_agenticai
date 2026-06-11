import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Send,
  Bot,
  User,
  RefreshCw,
  ShoppingBag,
  Mic,
  MicOff,
  Paperclip,
  X,
  FileText,
  Image as ImageIcon,
  Sparkles,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { chatAPI, ordersAPI } from '../api/client'
import {
  normalizeOrdersWithDisplayIds,
  getOrderDisplayId,
  getOrderRealId,
} from '../utils/orderDisplay'

function getOrderName(order) {
  return order?.product_name || order?.name || 'selected product'
}

function getOrderTracking(order) {
  return order?.tracking_id || 'not generated yet'
}

function getOrderAddress(order) {
  return order?.delivery_address || order?.address || 'N/A'
}

function getOrderEta(order) {
  return order?.delivery_estimate || order?.estimated_delivery || '3-5 days'
}

function extractOrderNumber(text) {
  const value = String(text || '').toLowerCase()
  const patterns = [/order\s*#?\s*(\d+)/, /#\s*(\d+)/, /order\s+number\s+(\d+)/]
  for (const pattern of patterns) {
    const match = value.match(pattern)
    if (match) return Number(match[1])
  }
  return null
}

function findOrderFromMessage(text, orders) {
  const orderNumber = extractOrderNumber(text)
  if (!orderNumber) return null
  return (
    orders.find(order => Number(getOrderDisplayId(order)) === Number(orderNumber)) ||
    orders.find(order => Number(getOrderRealId(order)) === Number(orderNumber)) ||
    null
  )
}

function orderPrompt(order) {
  return `I need help with my order #${getOrderDisplayId(order)}. Product: ${getOrderName(order)}. Current status: ${order.status || 'processing'}. Tracking ID: ${getOrderTracking(order)}. Estimated delivery: ${getOrderEta(order)}. Delivery address: ${getOrderAddress(order)}.`
}

function attachmentText(files) {
  if (!files.length) return ''
  return files
    .map(file => {
      const base = `- ${file.name} (${file.type || 'file'}, ${Math.round((file.size || 0) / 1024)} KB)`
      return file.extractedText ? `${base}\n  Extracted text: ${file.extractedText.slice(0, 1200)}` : base
    })
    .join('\n')
}

function smartLocalReply(text, orders, attachments = []) {
  const value = String(text || '').toLowerCase()
  const order = findOrderFromMessage(text, orders)

  if (value.includes('show my orders') || value === 'my orders') {
    if (!orders.length) return 'No orders found yet. Go to Shop, add a product to Cart, and place a demo order.'
    return orders
      .map(o => `Order #${getOrderDisplayId(o)}: ${getOrderName(o)} — ${o.status || 'processing'} — ₹${o.total_price || o.amount || o.price || '-'} — Tracking: ${getOrderTracking(o)}`)
      .join('\n')
  }

  if (attachments.length && !text.trim()) {
    return 'I received the attachment. Please type the related order number and what you want me to check, for example: “This invoice is for order #1, check payment status.”'
  }

  if (!order) return null

  const displayId = getOrderDisplayId(order)
  const productName = getOrderName(order)
  const status = order.status || 'processing'
  const tracking = getOrderTracking(order)
  const eta = getOrderEta(order)
  const address = getOrderAddress(order)
  const orderBlock = `Order #${displayId}: ${productName}\nCurrent status: ${status}\nTracking ID: ${tracking}\nEstimated delivery: ${eta}\nDelivery address: ${address}`

  const wantsProduct = [
    'i want the product', 'want the product', 'need the product', 'still want it',
    "don't want to cancel", 'dont want to cancel', 'do not want to cancel', 'i did not cancel',
    "didn't cancel", 'cancelled by mistake', 'canceled by mistake',
  ].some(phrase => value.includes(phrase))

  if (wantsProduct) {
    if (status === 'cancelled') {
      return `I understand. You still want the product, but this order is already cancelled.\n\n${orderBlock}\n\nA cancelled order cannot be shipped using the same order ID. You have two options:\n1. Place a new order for ${productName} from the Shop page.\n2. If you did not cancel this order yourself, create a support ticket so an agent can review why it was cancelled.\n\nRecommended next step: place a new order if you still want the product.`
    }
    return `Good news — this order is not cancelled.\n\n${orderBlock}\n\nYou can continue tracking this order. If you need help changing the address, delivery date, or payment details, tell me what you want to change.`
  }

  const negativeCancel = ["don't want to cancel", 'dont want to cancel', 'do not want to cancel', 'not cancel'].some(p => value.includes(p))
  if (!negativeCancel && (value.includes('cancel') || value.includes('cancellation'))) {
    if (status === 'processing') {
      return `I checked your cancellation request.\n\n${orderBlock}\n\nThis order is still processing, so cancellation can be requested before shipment. To keep an audit trail, create a ticket from Create Ticket or tell me “create a cancellation ticket”.`
    }
    return `I checked your cancellation request.\n\n${orderBlock}\n\nThis order cannot be cancelled automatically because its current status is “${status}”. If this is urgent or you did not request this status, create a support ticket for manual review.`
  }

  if (value.includes('track') || value.includes('where') || value.includes('arrival') || value.includes('arrive') || value.includes('delivery') || value.includes('status')) {
    if (status === 'processing') return `I checked your order.\n\n${orderBlock}\n\nYour order is still processing. Tracking will be generated after dispatch.`
    if (status === 'shipped') return `I checked your order.\n\n${orderBlock}\n\nYour order has been shipped. You can use the tracking ID above to follow the shipment.`
    if (status === 'delivered') return `I checked your order.\n\n${orderBlock}\n\nThis order is marked as delivered. If you did not receive it, create a delivery investigation ticket with any proof or screenshot.`
    if (status === 'cancelled') return `I checked your order.\n\n${orderBlock}\n\nThis order is cancelled, so tracking is not available and no shipment will happen.`
  }

  return null
}

async function buildAttachmentObjects(files) {
  const selected = Array.from(files || [])
  return Promise.all(
    selected.map(file => new Promise(resolve => {
      const item = { name: file.name, type: file.type, size: file.size, preview: null, extractedText: '' }
      if (file.type?.startsWith('image/')) {
        const reader = new FileReader()
        reader.onload = () => { item.preview = reader.result; resolve(item) }
        reader.readAsDataURL(file)
        return
      }
      if (file.type?.startsWith('text/') || /\.(txt|md|csv|json)$/i.test(file.name)) {
        const reader = new FileReader()
        reader.onload = () => { item.extractedText = String(reader.result || '').slice(0, 1800); resolve(item) }
        reader.readAsText(file)
        return
      }
      resolve(item)
    }))
  )
}

function MessageBubble({ message }) {
  const isUser = message.role === 'user'
  const badges = message.metadata
    ? [
        message.metadata.tool_used && 'Tool used',
        message.metadata.kb_used && 'KB used',
        message.metadata.memory_used && 'Memory used',
        message.metadata.escalated && 'Escalated',
      ].filter(Boolean)
    : []
  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div className={`chat-bubble ${isUser ? 'chat-bubble-user' : 'chat-bubble-ai'}`}>
        <div className="mb-1 flex items-center gap-2 text-xs font-semibold opacity-80">
          {isUser ? <User size={13} /> : <Bot size={13} />}
          <span>{isUser ? 'You' : 'AI Agent'}</span>
        </div>
        <p className="whitespace-pre-wrap text-sm leading-relaxed">{message.content}</p>
        {badges.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {badges.map(label => (
              <span key={label} className="rounded-full border border-white/10 px-2 py-0.5 text-[11px] opacity-80">{label}</span>
            ))}
          </div>
        )}
        {message.attachments?.length > 0 && (
          <div className="mt-3 space-y-2">
            {message.attachments.map((file, index) => (
              <div key={index} className="rounded-xl border border-white/10 bg-black/10 px-3 py-2 text-xs">
                <div className="flex items-center gap-2">
                  {file.type?.startsWith('image/') ? <ImageIcon size={14} /> : <FileText size={14} />}
                  <span>{file.name}</span>
                </div>
                {file.preview && <img src={file.preview} alt={file.name} className="mt-2 max-h-40 rounded-lg object-cover" />}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export default function Chat({ currentUser }) {
  const [messages, setMessages] = useState([{ role: 'bot', content: currentUser?.role === 'agent' ? 'I am your internal Agent Copilot. Ask me to summarize a ticket, draft a reply, find policy, or detect sentiment.' : currentUser?.role === 'admin' ? 'I am the Admin AI Test Playground. Test prompts, safety rules, tools, confidence, and escalation behavior here.' : 'Hi! I am your AI support agent. I can check orders, cancel processing orders, request refunds, update addresses, and list your orders.' }])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [orders, setOrders] = useState([])
  const [selectedOrderId, setSelectedOrderId] = useState(null)
  const [attachments, setAttachments] = useState([])
  const [listening, setListening] = useState(false)
  const bottomRef = useRef(null)
  const fileRef = useRef(null)
  const recognitionRef = useRef(null)
  const finalTranscriptRef = useRef('')
  const [searchParams] = useSearchParams()
  const urlPrompt = searchParams.get('prompt')
  const orderIdFromUrl = searchParams.get('order_id')
  const sessionStorageKey = `chat_session_id_${currentUser?.id || 'guest'}`

  const makeSessionId = () => {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID()
    return `chat_${Date.now()}_${Math.random().toString(36).slice(2)}`
  }

  const [sessionId, setSessionId] = useState(() => {
    const key = `chat_session_id_${currentUser?.id || 'guest'}`
    const existing = localStorage.getItem(key)
    if (existing) return existing

    const fresh = makeSessionId()
    localStorage.setItem(key, fresh)
    return fresh
  })

  const loadOrders = async () => {
    if (currentUser?.role !== 'user') return
    try {
      const r = await ordersAPI.mine()
      setOrders(normalizeOrdersWithDisplayIds(r.data || []))
    } catch {
      setOrders([])
    }
  }

  useEffect(() => {
    const existing = localStorage.getItem(sessionStorageKey)
    if (existing) {
      setSessionId(existing)
      return
    }

    const fresh = makeSessionId()
    localStorage.setItem(sessionStorageKey, fresh)
    setSessionId(fresh)
  }, [sessionStorageKey])

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages, loading])
  useEffect(() => { loadOrders() }, [currentUser?.role])
  useEffect(() => {
    if (!urlPrompt) return

    const key = `order_context_${orderIdFromUrl || 'none'}_${urlPrompt}`
    if (sessionStorage.getItem(key)) return
    sessionStorage.setItem(key, '1')

    const urlOrder = orders.find(order =>
      Number(getOrderRealId(order)) === Number(orderIdFromUrl) ||
      Number(getOrderDisplayId(order)) === Number(orderIdFromUrl)
    )

    if (urlOrder) {
      setSelectedOrderId(Number(getOrderDisplayId(urlOrder)))
    } else if (orderIdFromUrl && !Number.isNaN(Number(orderIdFromUrl))) {
      setSelectedOrderId(Number(orderIdFromUrl))
    }

    setMessages(prev => [...prev, { role: 'bot', content: 'I loaded the selected order details. Ask me what you want to do with this order — tracking, cancellation, refund, address change, or delivery help.' }])
    setInput(urlPrompt)
  }, [urlPrompt, orderIdFromUrl, orders])

  const quickSend = text => {
    const order = findOrderFromMessage(text, orders)
    if (order) setSelectedOrderId(Number(getOrderDisplayId(order)))
    setInput(text)
  }

  const selectOrderForChat = order => {
    const displayId = Number(getOrderDisplayId(order))
    setSelectedOrderId(displayId)
    setInput(`Track order #${displayId}`)
  }

  const handleFiles = async e => {
    const files = await buildAttachmentObjects(e.target.files)
    setAttachments(prev => [...prev, ...files])
    e.target.value = ''
  }

  const startVoice = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognition) {
      toast.error('Voice dictation is not supported in this browser. Use Chrome or Edge.')
      return
    }
    if (listening) {
      recognitionRef.current?.stop()
      setListening(false)
      return
    }
    finalTranscriptRef.current = ''
    const recognition = new SpeechRecognition()
    recognition.lang = 'en-IN'
    recognition.interimResults = false
    recognition.continuous = false
    recognition.maxAlternatives = 1
    recognition.onstart = () => setListening(true)
    recognition.onresult = event => {
      let spoken = ''
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        if (event.results[i].isFinal) spoken += event.results[i][0].transcript
      }
      spoken = spoken.trim()
      if (!spoken || spoken.toLowerCase() === finalTranscriptRef.current.toLowerCase()) return
      finalTranscriptRef.current = spoken
      setInput(prev => {
        const existing = prev.trim()
        if (!existing) return spoken
        if (existing.toLowerCase().includes(spoken.toLowerCase())) return existing
        return `${existing} ${spoken}`.trim()
      })
    }
    recognition.onerror = () => { setListening(false); toast.error('Voice dictation failed. Check microphone permission.') }
    recognition.onend = () => setListening(false)
    recognitionRef.current = recognition
    recognition.start()
  }

  const sendMessage = async () => {
    const text = input.trim()
    if ((!text && !attachments.length) || loading) return
    const attachedNow = attachments
    const attachmentContext = attachmentText(attachedNow)
    const messageForBackend = `${text || 'Please review my uploaded attachment.'}${attachmentContext ? `\n\nUploaded attachment details:\n${attachmentContext}` : ''}`

    const explicitOrder = findOrderFromMessage(text, orders)
    const orderIdForRequest = explicitOrder ? Number(getOrderDisplayId(explicitOrder)) : selectedOrderId

    if (explicitOrder) {
      setSelectedOrderId(orderIdForRequest)
    }

    setInput('')
    setAttachments([])
    setLoading(true)
    setMessages(prev => [...prev, { role: 'user', content: text || 'Uploaded attachment for analysis.', attachments: attachedNow }])

    try {
      const res = await chatAPI.message(messageForBackend, sessionId, attachedNow.map(f => ({ name: f.name, type: f.type, size: f.size })), orderIdForRequest)
      const data = res.data || {}
      setMessages(prev => [...prev, {
        role: 'bot',
        content: data.response || 'I checked your request. Please provide more details if you need help.',
        metadata: data,
      }])
      if (data.escalated && data.ticket_id) toast.success(`Escalated to ticket #${data.ticket_id}`)
      ordersAPI.mine().then(r => setOrders(normalizeOrdersWithDisplayIds(r.data || []))).catch(() => {})
    } catch (e) {
      console.log('Support chat API error', {
        status: e.response?.status,
        data: e.response?.data,
        message: e.message,
      })
      toast.error(e.response?.data?.detail || 'Failed to send message')
      setMessages(prev => [...prev, { role: 'bot', content: 'Something went wrong while contacting the support backend. Please check backend terminal.' }])
    } finally {
      setLoading(false)
    }
  }

  const newChat = async () => {
    try { await chatAPI.clearHistory(sessionId) } catch {}

    const fresh = makeSessionId()
    localStorage.setItem(sessionStorageKey, fresh)
    setSessionId(fresh)
    setSelectedOrderId(null)

    setInput('')
    setAttachments([])
    setMessages([{ role: 'bot', content: currentUser?.role === 'agent' ? 'New Agent Copilot session started. Which ticket should I help with?' : currentUser?.role === 'admin' ? 'New Admin AI test session started. Test a prompt, tool, or escalation scenario.' : 'New chat started. What can I help you with?' }])
  }

  const quickSuggestions = () => {
    if (currentUser?.role === 'agent') return ['Summarize ticket #2', 'Suggest professional reply', 'Find refund policy', 'Generate resolution note']
    if (currentUser?.role === 'admin') return ['Test refund safety rule', 'Show tool call trace', 'Evaluate prompt', 'Simulate escalation']
    const chips = ['Show my orders']
    orders.slice(0, 3).forEach(o => chips.push(`Track order #${getOrderDisplayId(o)}`))
    const cancellable = orders.find(o => o.status === 'processing')
    if (cancellable) chips.push(`Cancel order #${getOrderDisplayId(cancellable)}`)
    const refundable = orders.find(o => o.status === 'delivered')
    if (refundable) chips.push(`Refund order #${getOrderDisplayId(refundable)}`)
    return chips
  }

  return (
    <div className="chat-page h-[calc(100vh-60px)] grid lg:grid-cols-[minmax(0,1fr)_360px]">
      <section className="chat-main flex min-w-0 flex-col">
        <div className="chat-header flex items-center justify-between gap-3 border-b px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <div className="mb-1 inline-flex items-center gap-2 rounded-full border border-indigo-300/30 bg-indigo-500/10 px-2.5 py-1 text-xs font-semibold text-indigo-300">
              <Sparkles size={13} /> AI support identity
            </div>
            <h1 className="truncate text-xl font-bold text-[var(--text)]">
              {currentUser?.role === 'agent' ? 'Agent Copilot' : currentUser?.role === 'admin' ? 'AI Test Playground' : 'AI Customer Support Chat'}
            </h1>
            <p className="hidden text-sm text-[var(--text-muted)] sm:block">
              {currentUser?.role === 'agent' ? 'Internal support assistant: summaries, policies, suggested replies, sentiment' : currentUser?.role === 'admin' ? 'Admin console: prompt testing, tool tracing, safety and escalation behavior' : 'Customer support: orders, cancellations, refunds, address updates'}
            </p>
          </div>
          <button onClick={newChat} className="lav-button-soft inline-flex shrink-0 items-center gap-2"><RefreshCw size={15} /> New chat</button>
        </div>

        <div className="chat-canvas chat-scroll flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
          {messages.map((message, index) => <MessageBubble key={index} message={message} />)}
          {loading && <div className="chat-bubble chat-bubble-ai inline-flex items-center gap-1.5 text-sm">AI is thinking<span className="bounce-dot">.</span><span className="bounce-dot">.</span><span className="bounce-dot">.</span></div>}
          <div ref={bottomRef} />
        </div>

        <div className="chat-composer border-t p-4">
          <div className="mb-3 flex flex-wrap gap-2">
            {quickSuggestions().map(label => <button key={label} onClick={() => quickSend(label)} className="chat-chip">{label}</button>)}
          </div>

          {attachments.length > 0 && <div className="mb-3 flex flex-wrap gap-2">
            {attachments.map((file, index) => <div key={index} className="chat-attachment-chip">
              {file.type?.startsWith('image/') ? <ImageIcon size={13} /> : <FileText size={13} />}
              <span>{file.name}</span>
              <button onClick={() => setAttachments(prev => prev.filter((_, i) => i !== index))}><X size={13} /></button>
            </div>)}
          </div>}

          <div className="flex gap-2">
            <input ref={fileRef} type="file" multiple accept="image/*,.pdf,.doc,.docx,.txt,.md,.csv,.json" onChange={handleFiles} className="hidden" />
            <button onClick={() => fileRef.current?.click()} className="chat-icon-button" title="Upload screenshot, image, PDF, invoice, or document"><Paperclip size={18} /></button>
            <button onClick={startVoice} className={`chat-icon-button ${listening ? 'is-listening' : ''}`} title="Voice dictation">{listening ? <MicOff size={18} /> : <Mic size={18} />}</button>
            <input value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && sendMessage()} placeholder="Type or speak, e.g. I still want order #1" className="chat-input min-w-0 flex-1" />
            <button onClick={sendMessage} disabled={loading} className="chat-send-button"><Send size={18} /></button>
          </div>
        </div>
      </section>

      <aside className="chat-order-sidebar hidden overflow-y-auto border-l p-5 lg:block">
        <div className="mb-4 flex items-center gap-2"><ShoppingBag size={18} className="text-indigo-300" /><h2 className="font-semibold text-[var(--text)]">{currentUser?.role === 'user' ? 'My Orders' : currentUser?.role === 'agent' ? 'Agent Context' : 'Admin Controls'}</h2></div>
        {currentUser?.role === 'user' ? <div className="space-y-3">
          {orders.map(order => <button type="button" key={getOrderRealId(order)} onClick={() => selectOrderForChat(order)} className="chat-order-card">
            <div className="flex justify-between gap-3"><p className="font-semibold">#{getOrderDisplayId(order)} {getOrderName(order)}</p><span className="chat-status-pill">{order.status}</span></div>
            <p className="mt-1 text-sm opacity-80">₹{order.total_price || order.amount || order.price} · {order.tracking_id || 'No tracking yet'}</p>
          </button>)}
          {!orders.length && <p className="text-sm text-[var(--text-muted)]">No orders yet. Go to Shop and place a demo order.</p>}
        </div> : <div className="space-y-3 text-sm text-[var(--text-muted)]"><p>{currentUser?.role === 'agent' ? 'Use this assistant to generate replies, summarize ticket history, find policies, and prepare resolution notes.' : 'Use this playground to verify prompts, confidence thresholds, tool safety rules, and escalation routing.'}</p><p className="rounded-xl border border-indigo-300/30 bg-indigo-500/10 p-3 text-indigo-200">This page is intentionally different from the customer support chat.</p></div>}
      </aside>
    </div>
  )
}
