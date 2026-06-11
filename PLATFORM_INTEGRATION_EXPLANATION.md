# Platform Integration Explanation for Viva

This project is not only a chatbot. It is an agentic AI customer support platform connected to a demo ecommerce workflow.

## Customer flow

1. A customer registers or logs in.
2. The customer browses the Shop page, adds products to Cart, and places a demo ecommerce order.
3. The order becomes available inside Orders, AI Chat, and Create Ticket.
4. The customer can ask the AI about tracking, cancellation, refund, delivery address, product damage, payment issues, or policy questions.
5. The AI grounds the response using the selected order, the customer's history, knowledge base articles, and memory.
6. Risky or low-confidence issues are escalated to a human agent queue.

## RAG knowledge base

Admins can upload PDF, DOCX, TXT, MD, CSV, or JSON documents from Admin → Knowledge Base. The backend extracts text, chunks the content, stores it in `knowledge_entries`, and publishes approved chunks to Chroma when OpenAI embeddings are configured. If OpenAI is not configured, the system still performs keyword-based SQL retrieval so the demo works locally.

## Memory

The project supports Mem0 memory when API keys are configured. Without API keys, it uses a local fallback memory file so the AI can still remember repeated customer themes such as refund preference, delivery tracking issues, and previous order concerns.

## Tool calling

The AI can use ecommerce tools for:

- `get_order_status`
- `get_order_history`
- `cancel_order`
- `request_refund`
- `update_delivery_address`

The tools enforce business rules. For example, a processing order can be cancelled, but a shipped, delivered, cancelled, or refund-in-progress order cannot be cancelled automatically.

## Escalation

The AI escalates when sentiment is highly negative or when the issue is high risk, such as fraud, payment problems, delivery not received, product damage, repeated complaint, or explicit request for a human agent.

## Production widget

The widget in `widget/embed.js` can be embedded on an external website. It opens the support chat inside an iframe, supports contextual prompt passing, microphone permission, open/close API, and token handoff.

## Why this is advanced

The system combines ecommerce operations, AI chat, memory, RAG, tool calling, ticketing, escalation, role-based dashboards, analytics, admin controls, and an embeddable widget. That makes it stronger than a normal customer-support chatbot.
