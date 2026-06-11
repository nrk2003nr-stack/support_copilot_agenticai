"""
Unified LLM provider — supports OpenAI and Google Gemini.
Set AI_PROVIDER=gemini in .env to use the free Gemini API.
"""
from __future__ import annotations
from core.config import settings


def get_llm(temperature: float = 0.2):
    """Returns the configured LangChain LLM."""
    if settings.AI_PROVIDER == "gemini" and settings.GEMINI_API_KEY:
        from langchain_google_genai import ChatGoogleGenerativeAI
        return ChatGoogleGenerativeAI(
            model=settings.GEMINI_MODEL,
            temperature=temperature,
            google_api_key=settings.GEMINI_API_KEY,
        )
    elif settings.OPENAI_API_KEY:
        from langchain_openai import ChatOpenAI
        return ChatOpenAI(
            model=settings.OPENAI_MODEL,
            temperature=temperature,
            openai_api_key=settings.OPENAI_API_KEY,
        )
    else:
        raise ValueError(
            "No AI API key found. Set GEMINI_API_KEY in .env for the free option. "
            "Get a free key at https://aistudio.google.com/app/apikey"
        )


def get_embeddings():
    """Returns the configured embeddings model."""
    if settings.AI_PROVIDER == "gemini" and settings.GEMINI_API_KEY:
        from langchain_google_genai import GoogleGenerativeAIEmbeddings
        return GoogleGenerativeAIEmbeddings(
            model="models/embedding-001",
            google_api_key=settings.GEMINI_API_KEY,
        )
    elif settings.OPENAI_API_KEY:
        from langchain_openai import OpenAIEmbeddings
        return OpenAIEmbeddings(openai_api_key=settings.OPENAI_API_KEY)
    else:
        return None  # Will use SQL keyword fallback