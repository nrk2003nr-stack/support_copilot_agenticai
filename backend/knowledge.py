from __future__ import annotations

import os
import re
import tempfile
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from auth.models import UserRole
from core.config import settings
from core.database import get_db
from core.security import get_current_user, require_role
from tickets.models import KnowledgeEntry

knowledge_router = APIRouter(prefix="/knowledge", tags=["knowledge"])


class KnowledgeCreate(BaseModel):
    question: str = Field(..., min_length=3)
    answer: str = Field(..., min_length=3)
    product: str = "general"
    topic: str = "support"
    language: str = "en"
    status: str = "draft"
    source_ticket_id: Optional[int] = None


class KnowledgeUpdate(BaseModel):
    question: Optional[str] = None
    answer: Optional[str] = None
    product: Optional[str] = None
    topic: Optional[str] = None
    language: Optional[str] = None
    status: Optional[str] = None


class KnowledgeSearch(BaseModel):
    query: str
    n_results: int = 3
    language: str | None = "en"


def _tokenize(text: str) -> set[str]:
    return set(re.findall(r"[a-z0-9]+", (text or "").lower()))


def _get_chroma_collection():
    """Get ChromaDB collection using Gemini or OpenAI embeddings."""
    try:
        import chromadb
        from core.config import settings

        # Try Gemini embeddings first (free)
        if settings.GEMINI_API_KEY:
            from langchain_google_genai import GoogleGenerativeAIEmbeddings
            embeddings = GoogleGenerativeAIEmbeddings(
                model="models/embedding-001",
                google_api_key=settings.GEMINI_API_KEY,
            )
        elif settings.OPENAI_API_KEY:
            from langchain_openai import OpenAIEmbeddings
            embeddings = OpenAIEmbeddings(openai_api_key=settings.OPENAI_API_KEY)
        else:
            print("[KB] No embeddings API key — using SQL keyword search fallback")
            return None, None

        path = settings.CHROMA_PATH or settings.CHROMA_PERSIST_DIR
        client = chromadb.PersistentClient(path=path)
        collection = client.get_or_create_collection("knowledge_base")
        return collection, embeddings

    except Exception as exc:
        print(f"[KB] Chroma disabled, using SQL fallback: {exc}")
        return None, None


def publish_to_chroma(entry: KnowledgeEntry, db: Session) -> KnowledgeEntry:
    collection, embeddings = _get_chroma_collection()
    if not collection or not embeddings:
        return entry
    doc_text = f"Q: {entry.question}\nA: {entry.answer}"
    collection.upsert(
        ids=[f"kb_{entry.id}"],
        documents=[doc_text],
        embeddings=[embeddings.embed_query(doc_text)],
        metadatas=[{
            "source": entry.source,
            "ticket_id": str(entry.source_ticket_id or ""),
            "product": entry.product,
            "topic": entry.topic,
            "language": entry.language,
            "status": entry.status,
        }],
    )
    entry.added_to_chroma = True
    db.commit()
    db.refresh(entry)
    return entry


def add_to_knowledge_base(
    question: str,
    answer: str,
    source_ticket_id: Optional[int],
    approved_by: Optional[int],
    db: Session,
    status: str = "draft",
    product: str = "general",
    topic: str = "support",
    language: str = "en",
    source: str | None = None,
):
    entry = KnowledgeEntry(
        question=question,
        answer=answer,
        source_ticket_id=source_ticket_id,
        approved_by=approved_by if status == "approved" else None,
        product=product or "general",
        topic=topic or "support",
        language=language or "en",
        source=source or ("agent_resolution" if source_ticket_id else "manual"),
        status=status or "draft",
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    if entry.status == "approved":
        publish_to_chroma(entry, db)
    return entry


def search_knowledge_base(query: str, db: Optional[Session] = None, n_results: int = 3, language: Optional[str] = None) -> list[str]:
    collection, embeddings = _get_chroma_collection()
    if collection and embeddings:
        try:
            where = {"status": "approved"}
            if language:
                where["language"] = language
            results = collection.query(
                query_embeddings=[embeddings.embed_query(query)],
                n_results=n_results,
                where=where,
                include=["documents"],
            )
            docs = results.get("documents") or []
            if docs and docs[0]:
                return docs[0]
        except Exception as exc:
            print(f"[KB] Chroma search failed, using SQL fallback: {exc}")

    if not db:
        return []
    terms = _tokenize(query)
    entries = db.query(KnowledgeEntry).filter(KnowledgeEntry.status == "approved").all()
    scored = []
    for entry in entries:
        if language and entry.language != language:
            continue
        text = f"{entry.question} {entry.answer} {entry.topic} {entry.product}"
        score = len(terms & _tokenize(text))
        if score:
            scored.append((score, f"Q: {entry.question}\nA: {entry.answer}"))
    scored.sort(key=lambda item: item[0], reverse=True)
    return [text for _, text in scored[:n_results]]


def _chunk_text(text: str, max_chars: int = 1400) -> list[str]:
    clean = re.sub(r"\s+", " ", (text or "")).strip()
    if not clean:
        return []
    chunks = []
    start = 0
    while start < len(clean):
        end = min(start + max_chars, len(clean))
        if end < len(clean):
            split_at = clean.rfind(". ", start, end)
            if split_at > start + 300:
                end = split_at + 1
        chunks.append(clean[start:end].strip())
        start = end
    return [c for c in chunks if c]


async def _extract_upload_text(file: UploadFile) -> str:
    name = file.filename or "document"
    suffix = Path(name).suffix.lower()
    content = await file.read()
    if len(content) > 8 * 1024 * 1024:
        raise HTTPException(status_code=400, detail=f"{name} is larger than 8MB")

    if suffix in {".txt", ".md", ".csv", ".json"} or (file.content_type or "").startswith("text/"):
        return content.decode("utf-8", errors="ignore")

    if suffix == ".pdf":
        try:
            from pypdf import PdfReader
            with tempfile.NamedTemporaryFile(delete=False, suffix=".pdf") as tmp:
                tmp.write(content)
                tmp_path = tmp.name
            try:
                reader = PdfReader(tmp_path)
                return "\n".join(page.extract_text() or "" for page in reader.pages)
            finally:
                Path(tmp_path).unlink(missing_ok=True)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Could not read PDF {name}: {exc}")

    if suffix in {".docx", ".doc"}:
        try:
            import docx2txt
            with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
                tmp.write(content)
                tmp_path = tmp.name
            try:
                return docx2txt.process(tmp_path) or ""
            finally:
                Path(tmp_path).unlink(missing_ok=True)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Could not read Word document {name}: {exc}")

    raise HTTPException(status_code=400, detail=f"Unsupported file type for {name}. Use PDF, DOCX, TXT, MD, CSV, or JSON.")


@knowledge_router.get("")
@knowledge_router.get("/")
def list_entries(
    status: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    query = db.query(KnowledgeEntry)
    if current_user.role == UserRole.user:
        query = query.filter(KnowledgeEntry.status == "approved")
    elif status:
        query = query.filter(KnowledgeEntry.status == status)
    return query.order_by(KnowledgeEntry.created_at.desc()).all()


@knowledge_router.post("/search")
def search_entries(req: KnowledgeSearch, db: Session = Depends(get_db), current_user=Depends(get_current_user)):
    docs = search_knowledge_base(req.query, db=db, n_results=req.n_results, language=req.language)
    return {"results": docs, "count": len(docs)}


@knowledge_router.post("", status_code=201)
@knowledge_router.post("/", status_code=201)
def create_entry(req: KnowledgeCreate, db: Session = Depends(get_db), current_user=Depends(require_role("agent", "admin"))):
    return add_to_knowledge_base(**req.model_dump(), approved_by=current_user.id if req.status == "approved" else None, db=db)


@knowledge_router.post("/upload", status_code=201)
async def upload_documents(
    files: list[UploadFile] = File(...),
    topic: str = Form("support"),
    product: str = Form("general"),
    language: str = Form("en"),
    status: str = Form("approved"),
    db: Session = Depends(get_db),
    current_user=Depends(require_role("admin")),
):
    """Upload PDF/DOCX/TXT files and convert them into approved KB chunks.

    This is the real RAG document-ingestion endpoint. If OPENAI_API_KEY is set,
    approved chunks are embedded into Chroma. Without OpenAI, SQL keyword search
    still works, so the demo remains functional.
    """
    created = []
    for file in files:
        text = await _extract_upload_text(file)
        chunks = _chunk_text(text)
        if not chunks:
            raise HTTPException(status_code=400, detail=f"No readable text found in {file.filename}")
        for index, chunk in enumerate(chunks[:30], start=1):
            entry = add_to_knowledge_base(
                question=f"Document: {file.filename} — part {index}",
                answer=chunk,
                source_ticket_id=None,
                approved_by=current_user.id if status == "approved" else None,
                db=db,
                status=status,
                product=product,
                topic=topic,
                language=language,
                source="document_upload",
            )
            created.append(entry)
    return {"message": "Documents uploaded and indexed", "count": len(created), "entries": created}


@knowledge_router.patch("/{entry_id}")
def update_entry(entry_id: int, req: KnowledgeUpdate, db: Session = Depends(get_db), current_user=Depends(require_role("admin"))):
    entry = db.query(KnowledgeEntry).filter(KnowledgeEntry.id == entry_id).first()
    if not entry:
        raise HTTPException(status_code=404, detail="Knowledge entry not found")
    for key, value in req.model_dump(exclude_unset=True).items():
        setattr(entry, key, value)
    if entry.status == "approved":
        entry.approved_by = current_user.id
    db.commit()
    db.refresh(entry)
    if entry.status == "approved":
        publish_to_chroma(entry, db)
    return entry


@knowledge_router.delete("/{entry_id}")
def delete_entry(entry_id: int, db: Session = Depends(get_db), _=Depends(require_role("admin"))):
    entry = db.query(KnowledgeEntry).filter(KnowledgeEntry.id == entry_id).first()
    if not entry:
        raise HTTPException(status_code=404, detail="Knowledge entry not found")
    db.delete(entry)
    db.commit()
    return {"message": "Deleted"}
