"""
LangGraph Agentic AI Pipeline — FIXED VERSION
=============================================
Save this as: backend/agents/graph.py

Supports both OpenAI and Gemini (free).
8-node pipeline:
  detect_language → sentiment → memory_fetch → check_handoff
    → rag → tools → respond → memory_save → END

This file is now PROPERLY CONNECTED to routers/chat.py.
"""
from __future__ import annotations

import json
from typing import TypedDict, Optional, List, Any

from langgraph.graph import StateGraph, END
from core.config import settings


# ── State schema ──────────────────────────────────────────────────────────────

class AgentState(TypedDict):
    ticket_id: Optional[int]
    customer_id: int
    customer_name: str
    message: str
    chat_history: List[dict]
    selected_order_id: Optional[int]
    resolved_order_id: Optional[int]
    language: str
    sentiment_score: float
    urgency_score: int
    needs_handoff: bool
    rag_context: str
    sources: List[str]
    memory_context: str
    response: str
    intent: str
    confidence: float
    tool_result: str
    used_tools: bool
    used_kb: bool
    used_memory: bool
    db: Any


# ── LLM factory ───────────────────────────────────────────────────────────────

def _get_llm(temperature: float = 0.2):
    """Returns the configured LLM (Gemini preferred, OpenAI fallback)."""
    if getattr(settings, "GEMINI_API_KEY", "") :
        from langchain_google_genai import ChatGoogleGenerativeAI
        return ChatGoogleGenerativeAI(
            model=getattr(settings, "GEMINI_MODEL", "gemini-1.5-flash"),
            temperature=temperature,
            google_api_key=settings.GEMINI_API_KEY,
        )
    elif getattr(settings, "OPENAI_API_KEY", ""):
        from langchain_openai import ChatOpenAI
        return ChatOpenAI(
            model=getattr(settings, "OPENAI_MODEL", "gpt-4o-mini"),
            temperature=temperature,
            openai_api_key=settings.OPENAI_API_KEY,
        )
    raise ValueError(
        "No AI API key found.\n"
        "Get a FREE Gemini key at: https://aistudio.google.com/app/apikey\n"
        "Then add to .env: GEMINI_API_KEY=AIzaSy..."
    )


# ── Node 1: Language Detection ────────────────────────────────────────────────

async def detect_language_node(state: AgentState) -> AgentState:
    """Detect which language the customer is writing in."""
    try:
        llm = _get_llm(temperature=0)
        result = await llm.ainvoke([{
            "role": "user",
            "content": (
                f'Detect the language of this text. '
                f'Reply ONLY with JSON like: {{"language": "en"}}\n'
                f'Use ISO 639-1 codes (en, ml, hi, es, fr, de, ar, ta, etc.)\n'
                f'Text: "{state["message"]}"'
            )
        }])
        raw = result.content.strip()
        # Strip markdown code blocks if present
        raw = raw.replace("```json", "").replace("```", "").strip()
        data = json.loads(raw)
        state["language"] = data.get("language", "en")
    except Exception:
        state["language"] = "en"
    return state


# ── Node 2: Sentiment Analysis ────────────────────────────────────────────────

async def sentiment_node(state: AgentState) -> AgentState:
    """Score the sentiment and urgency of the customer message."""
    try:
        llm = _get_llm(temperature=0)
        result = await llm.ainvoke([{
            "role": "user",
            "content": (
                'Analyze this customer support message.\n'
                'Reply ONLY with JSON (no extra text):\n'
                '{"score": -0.8, "urgency": 3, "emotion": "frustrated"}\n'
                'score: -1.0 (very angry) to 1.0 (very happy)\n'
                'urgency: 1 (low) to 5 (critical emergency)\n'
                f'Message: "{state["message"]}"'
            )
        }])
        raw = result.content.strip().replace("```json", "").replace("```", "").strip()
        data = json.loads(raw)
        state["sentiment_score"] = float(data.get("score", 0))
        state["urgency_score"] = int(data.get("urgency", 2))
    except Exception:
        # Use keyword-based fallback if LLM fails
        text_lower = state["message"].lower()
        negative_words = ["angry", "terrible", "awful", "fraud", "worst", "scam", "lawsuit"]
        positive_words = ["thanks", "great", "perfect", "happy", "solved"]
        neg = sum(1 for w in negative_words if w in text_lower)
        pos = sum(1 for w in positive_words if w in text_lower)
        state["sentiment_score"] = max(-1.0, min(1.0, (pos - neg) / max(3, pos + neg + 1)))
        state["urgency_score"] = 4 if neg >= 2 else 2
    return state


# ── Node 3: Memory Retrieval ──────────────────────────────────────────────────

async def memory_node(state: AgentState) -> AgentState:
    """Fetch customer memory from Mem0 or JSON file."""
    try:
        from services.memory import get_customer_memory
        memories = get_customer_memory(state["customer_id"], db=state.get("db"))
        if memories:
            state["memory_context"] = "\n".join(f"- {m}" for m in memories)
            state["used_memory"] = True
        else:
            state["memory_context"] = "No previous interactions found for this customer."
            state["used_memory"] = False
    except Exception as e:
        print(f"[Graph] Memory fetch error: {e}")
        state["memory_context"] = ""
        state["used_memory"] = False
    return state


# ── Node 4: Handoff Decision ──────────────────────────────────────────────────

def check_handoff_node(state: AgentState) -> AgentState:
    """Determine if this needs a human agent."""
    human_keywords = [
        "human", "agent", "person", "manager", "supervisor",
        "speak to someone", "real person", "talk to", "legal", "lawsuit",
        "this is ridiculous", "i am angry", "i'm angry",
    ]
    triggers = [
        state["sentiment_score"] < -0.65,
        state["urgency_score"] >= 4,
        any(kw in state["message"].lower() for kw in human_keywords),
    ]
    state["needs_handoff"] = any(triggers)
    return state


# ── Node 5: RAG Knowledge Retrieval ──────────────────────────────────────────

async def rag_node(state: AgentState) -> AgentState:
    """Retrieve relevant knowledge base articles via ChromaDB or SQL."""
    if state.get("needs_handoff"):
        state["rag_context"] = ""
        state["sources"] = []
        state["used_kb"] = False
        return state

    try:
        from knowledge import search_knowledge_base
        docs = search_knowledge_base(
            state["message"],
            db=state.get("db"),
            n_results=3,
            language=state.get("language", "en"),
        )
        if docs:
            state["rag_context"] = "\n\n".join(docs)
            state["sources"] = ["knowledge_base"]
            state["used_kb"] = True
        else:
            state["rag_context"] = ""
            state["sources"] = []
            state["used_kb"] = False
    except Exception as e:
        print(f"[Graph] RAG error: {e}")
        state["rag_context"] = ""
        state["sources"] = []
        state["used_kb"] = False
    return state


# ── Node 6: Tool Execution (Order Actions) ───────────────────────────────────

async def tool_node(state: AgentState) -> AgentState:
    """
    Route to the appropriate order tool based on intent.
    Direct tool results skip the LLM — faster and more accurate.
    """
    try:
        from services.ai_agent import detect_intent, _extract_new_address
        from services.tools import (
            order_history_text, order_status_text, cancel_order_text,
            request_refund_text, update_address_text, address_update_check_text,
        )

        message = state["message"]
        customer_id = state["customer_id"]
        intent, confidence = detect_intent(message)
        state["intent"] = intent
        state["confidence"] = confidence

        from services.conversation_context import resolve_order_id

        order_id, order_source = resolve_order_id(
            message=message,
            intent=intent,
            chat_history=state.get("chat_history", []),
            selected_order_id=state.get("selected_order_id"),
        )

        state["resolved_order_id"] = order_id

        if order_source in {"chat_history", "frontend_selected_order"}:
            state["used_memory"] = True        
        tool_result = ""
        used_tools = False

        if intent == "list_orders":
            tool_result = order_history_text(customer_id)
            used_tools = True

        elif intent == "order_status" and order_id:
            tool_result = order_status_text(customer_id, order_id)
            used_tools = True

        elif intent == "cancel_order" and order_id:
            tool_result = cancel_order_text(customer_id, order_id)
            used_tools = True

        elif intent in {"refund_or_return_request", "damaged_product_complaint"} and order_id:
            tool_result = request_refund_text(customer_id, order_id, message)
            used_tools = True

        elif intent == "update_address" and order_id:
            new_addr = _extract_new_address(message)
            if new_addr:
                tool_result = update_address_text(customer_id, order_id, new_addr)
            else:
                tool_result = address_update_check_text(customer_id, order_id)
            used_tools = True

        elif intent == "reorder" and order_id:
            from services.tools import reorder
            tool_result = reorder(customer_id, order_id)
            used_tools = True

        elif intent in {
            "order_status",
            "cancel_order",
            "refund_or_return_request",
            "damaged_product_complaint",
            "update_address",
            "reorder",
        }:
            tool_result = (
                "Please tell me the order number, for example: "
                "refund order #3, cancel order #2, or track order #1."
            )
            used_tools = False

        state["tool_result"] = tool_result
        state["used_tools"] = used_tools

        if used_tools:
            state["sources"] = list(set(state.get("sources", []) + ["order-tools"]))

    except Exception as e:
        print(f"[Graph] Tool node error: {e}")
        state["tool_result"] = ""
        state["used_tools"] = False
        state["intent"] = "general_support"
        state["confidence"] = 0.6

    return state


# ── Node 7: Response Generation ───────────────────────────────────────────────

async def response_node(state: AgentState) -> AgentState:
    """
    Generate the final customer-facing response.
    Uses tool result directly if available (fast path).
    Falls back to LLM with full context for general queries.
    """
    # Fast path: tool gave a complete answer
    if state.get("tool_result") and len(state["tool_result"]) > 10:
        state["response"] = state["tool_result"]
        return state

    # Handoff response
    if state.get("needs_handoff"):
        handoff_messages = {
            "en": "I understand this is urgent and important. I'm escalating your case to a human support agent who will assist you shortly. Your ticket has been created.",
            "ml": "ഞാൻ മനസ്സിലാക്കുന്നു. നിങ്ങളുടെ കേസ് ഒരു ഹ്യൂമൻ ഏജന്റിലേക്ക് കൈമാറുന്നു.",
            "hi": "मैं समझता हूं। आपका मामला एक मानव एजेंट को सौंपा जा रहा है।",
            "ta": "புரிகிறது. உங்கள் விஷயம் ஒரு மனித ஆதரவு முகவரிடம் அனுப்பப்படுகிறது.",
        }
        state["response"] = handoff_messages.get(
            state.get("language", "en"), handoff_messages["en"]
        )
        return state

    # LLM response for general/policy queries
    try:
        llm = _get_llm(temperature=0.3)
        lang = state.get("language", "en")

        system_parts = [
            f"You are ShopEasy Support Copilot — a helpful, professional AI support agent.",
            f"Always respond in language: {lang} (match the customer's language exactly).",
            f"Be concise (max 120 words), empathetic, and solution-focused.",
            f"Customer: {state.get('customer_name', 'Customer')} (ID: {state.get('customer_id')})",
        ]

        mem = state.get("memory_context", "")
        if mem and "No previous" not in mem:
            system_parts.append(f"\nCustomer history (use for personalization):\n{mem}")

        rag = state.get("rag_context", "")
        if rag:
            system_parts.append(f"\nRelevant knowledge base information:\n{rag}")
            system_parts.append("Use this knowledge to answer policy questions accurately.")

        system_parts.append(
            "\nIf unsure, be honest and offer to escalate. "
            "Never fabricate order details — use tools for that."
        )

        system_content = "\n".join(system_parts)

        # Build message list
        messages = [{"role": "system", "content": system_content}]

        for h in (state.get("chat_history") or [])[-6:]:
            role = h.get("role", "user")
            if role in ("bot", "assistant"):
                role = "assistant"
            else:
                role = "user"
            messages.append({"role": role, "content": h.get("content", "")})

        messages.append({"role": "user", "content": state["message"]})

        result = await llm.ainvoke(messages)
        state["response"] = result.content

    except Exception as e:
        print(f"[Graph] Response node LLM error: {e}")
        # Final fallback — rule-based response
        try:
            from services.ai_agent import _fallback_reply
            from knowledge import search_knowledge_base
            kb_docs = search_knowledge_base(state["message"], db=state.get("db"), n_results=3)
            from services.memory import get_customer_memory
            memories = get_customer_memory(state["customer_id"], db=state.get("db"))
            state["response"] = _fallback_reply(
                state["message"], state["customer_id"], kb_docs, memories
            )
        except Exception as e2:
            print(f"[Graph] Fallback also failed: {e2}")
            state["response"] = (
                "I'm having trouble right now. Please try again in a moment, "
                "or type 'talk to agent' to reach a human support agent."
            )

    return state


# ── Node 8: Memory Save ───────────────────────────────────────────────────────

async def memory_save_node(state: AgentState) -> AgentState:
    """Save noteworthy facts from this conversation to memory."""
    try:
        from services.memory import save_customer_memory
        save_customer_memory(
            customer_id=state["customer_id"],
            user_msg=state["message"],
            ai_msg=state.get("response", ""),
            db=state.get("db"),
        )
    except Exception as e:
        print(f"[Graph] Memory save error: {e}")
    return state


# ── Build the Graph ───────────────────────────────────────────────────────────

def build_graph():
    g = StateGraph(AgentState)

    # Register all 8 nodes
    g.add_node("detect_language", detect_language_node)
    g.add_node("sentiment", sentiment_node)
    g.add_node("memory_fetch", memory_node)
    g.add_node("check_handoff", check_handoff_node)
    g.add_node("rag", rag_node)
    g.add_node("tools", tool_node)
    g.add_node("respond", response_node)
    g.add_node("memory_save", memory_save_node)

    # Wire the pipeline in order
    g.set_entry_point("detect_language")
    g.add_edge("detect_language", "sentiment")
    g.add_edge("sentiment", "memory_fetch")
    g.add_edge("memory_fetch", "check_handoff")
    g.add_edge("check_handoff", "rag")
    g.add_edge("rag", "tools")
    g.add_edge("tools", "respond")
    g.add_edge("respond", "memory_save")
    g.add_edge("memory_save", END)

    return g.compile()


# Build the graph once when the module loads
graph = build_graph()


# ── Public entrypoint (called from routers/chat.py) ───────────────────────────

async def run_support_agent(
    customer_id: int,
    customer_name: str,
    message: str,
    chat_history: list[dict],
    db,
    ticket_id: int | None = None,
    selected_order_id: int | None = None,
) -> dict:
    """
    Run the full 8-node LangGraph pipeline.
    Called by: backend/routers/chat.py → send_message()
    """
    initial_state: AgentState = {
        "ticket_id": ticket_id,
        "customer_id": customer_id,
        "customer_name": customer_name,
        "message": message,
        "chat_history": chat_history,
        "selected_order_id": selected_order_id,
        "resolved_order_id": None,
        "language": "en",
        "sentiment_score": 0.0,
        "urgency_score": 2,
        "needs_handoff": False,
        "rag_context": "",
        "sources": [],
        "memory_context": "",
        "response": "",
        "intent": "general_support",
        "confidence": 0.6,
        "tool_result": "",
        "used_tools": False,
        "used_kb": False,
        "used_memory": False,
        "db": db,
    }

    result = await graph.ainvoke(initial_state)

    # Normalize sentiment label
    score = result["sentiment_score"]
    if score > 0.15:
        sentiment_label = "positive"
    elif score < -0.15:
        sentiment_label = "negative"
    else:
        sentiment_label = "neutral"

    return {
        "response": result["response"],
        "language": result["language"],
        "sentiment_score": result["sentiment_score"],
        "urgency_score": result["urgency_score"],
        "needs_handoff": result["needs_handoff"],
        "sources": result["sources"],
        "intent": result["intent"],
        "confidence": result["confidence"],
        "resolved_order_id": result.get("resolved_order_id"),
        # These fields match what routers/chat.py expects:
        "used_tools": result["used_tools"],
        "used_kb": result["used_kb"],
        "used_memory": result["used_memory"],
        "escalated": result["needs_handoff"],
        "memory_used": result["used_memory"],
        "kb_used": result["used_kb"],
        "tool_used": result["used_tools"],
        "tools_used": ["order-tools"] if result["used_tools"] else [],
        "escalation_reason": (
            "Negative sentiment or human request" if result["needs_handoff"] else None
        ),
        "sentiment": {
            "label": sentiment_label,
            "score": result["sentiment_score"],
            "normalized": result["sentiment_score"],
        },
    }