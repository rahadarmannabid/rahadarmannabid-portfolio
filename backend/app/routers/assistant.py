import json
import logging

from fastapi import APIRouter, Depends, File, HTTPException, Request, Response, UploadFile
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from ..assistant import agent, content, files, llm, visitor, web
from ..auth import (
    ASSISTANT_COOKIE,
    ASSISTANT_MAX_AGE,
    assistant_unlocked,
    issue_assistant_token,
    require_assistant,
    verify_password,
)
from ..database import ASSISTANT_PASSWORD_EVERY_CHANGE, OPENROUTER_MODEL, VISITOR_CHAT_ENABLED, SessionLocal, get_db
from ..models import ChatMessage, Conversation, Memory, Proposal, Revision, StoredFile, VisitorQuestion

router = APIRouter(prefix="/api/assistant")
log = logging.getLogger(__name__)


class UnlockIn(BaseModel):
    password: str


class ChatIn(BaseModel):
    conversation_id: int | None = None
    text: str = Field("", max_length=20000)
    file_ids: list[int] = Field(default_factory=list, max_length=20)


class VisitorTurn(BaseModel):
    role: str = Field(max_length=20)
    text: str = Field("", max_length=8000)


class AskIn(BaseModel):
    text: str = Field(min_length=1, max_length=2000)
    history: list[VisitorTurn] = Field(default_factory=list, max_length=40)
    chat_id: str = Field("", max_length=40)


class ApplyIn(BaseModel):
    password: str = ""


@router.get("/status")
def status(request: Request):
    return {
        "unlocked": assistant_unlocked(request),
        "configured": llm.configured(),
        "model": OPENROUTER_MODEL,
        "password_every_change": ASSISTANT_PASSWORD_EVERY_CHANGE,
        "web_search": web.search_provider(),
        "visitor_chat": VISITOR_CHAT_ENABLED and llm.configured(),
    }


@router.post("/ask")
async def ask(body: AskIn, request: Request):
    """The visitors' chat: no password, read-only, answers only from the site's content. Every question is logged."""
    text = body.text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Write a question first.")
    if not (VISITOR_CHAT_ENABLED and llm.configured()):
        raise HTTPException(status_code=404, detail="The chat is turned off")
    try:
        visitor.check_limit(request.client.host if request.client else "unknown")
    except visitor.VisitorLimit as err:
        raise HTTPException(status_code=429, detail=str(err))

    async def events():
        db = SessionLocal()
        try:
            question_id = _log_question(db, body.chat_id, text)  # first, so it is kept even if answering fails
            async for event in visitor.run(db, [turn.model_dump() for turn in body.history], text):
                if event["type"] == "text":
                    _log_answer(db, question_id, event["text"])
                yield _sse(event)
        except Exception:
            log.exception("Visitor chat failed")
            yield _sse({"type": "error", "text": "Sorry, something went wrong. Please try again."})
        finally:
            yield _sse({"type": "done"})
            db.close()

    return StreamingResponse(events(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


def _log_question(db: Session, chat_id: str, text: str) -> int | None:
    """Save a visitor's question. A logging problem must never stop the visitor from getting an answer."""
    try:
        row = VisitorQuestion(chat_id=chat_id, question=text)
        db.add(row)
        db.commit()
        return row.id
    except Exception:
        db.rollback()
        log.exception("Could not log a visitor's question")
        return None


def _log_answer(db: Session, question_id: int | None, answer: str) -> None:
    if question_id is None:
        return
    try:
        db.execute(update(VisitorQuestion).where(VisitorQuestion.id == question_id).values(answer=answer))
        db.commit()
    except Exception:
        db.rollback()
        log.exception("Could not log the answer to a visitor's question")


@router.post("/unlock")
def unlock(body: UnlockIn, request: Request, response: Response):
    verify_password(request, body.password)
    response.set_cookie(
        ASSISTANT_COOKIE, issue_assistant_token(), httponly=True, samesite="strict", max_age=ASSISTANT_MAX_AGE, path="/api/assistant"
    )
    return {"ok": True}


@router.post("/lock")
def lock(response: Response):
    response.delete_cookie(ASSISTANT_COOKIE, path="/api/assistant")
    return {"ok": True}


# ---------- chat ----------


@router.post("/chat")
async def chat(body: ChatIn, request: Request):
    require_assistant(request)
    if not body.text.strip() and not body.file_ids:
        raise HTTPException(status_code=400, detail="Write a message or attach a file.")
    db = SessionLocal()
    try:
        if body.conversation_id is not None:
            conversation = db.get(Conversation, body.conversation_id)
            if conversation is None:
                raise HTTPException(status_code=404, detail="That conversation no longer exists")
        else:
            conversation = Conversation()
            db.add(conversation)
            db.commit()
            db.refresh(conversation)
        file_ids = [fid for fid in body.file_ids if db.get(StoredFile, fid) is not None]
    except Exception:
        db.close()
        raise

    async def events():
        try:
            yield _sse({"type": "conversation", "conversation_id": conversation.id})
            async for event in agent.run_turn(db, conversation, body.text, file_ids):
                yield _sse(event)
        except Exception as err:  # report anything unexpected to the panel instead of a broken stream
            yield _sse({"type": "error", "text": f"Something went wrong: {err}"})
            yield _sse({"type": "done", "conversation_id": conversation.id})
        finally:
            db.close()

    return StreamingResponse(events(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


def _sse(event: dict) -> str:
    return f"data: {json.dumps(event, ensure_ascii=False, default=str)}\n\n"


@router.get("/conversations")
def conversations(request: Request, db: Session = Depends(get_db)):
    require_assistant(request)
    rows = db.scalars(select(Conversation).order_by(Conversation.updated_at.desc()).limit(100))
    return [{"id": r.id, "title": r.title, "updated_at": r.updated_at} for r in rows]


@router.get("/conversations/{conversation_id}")
def conversation(conversation_id: int, request: Request, db: Session = Depends(get_db)):
    """The conversation as the panel shows it: owner messages, assistant replies, and change previews."""
    require_assistant(request)
    if db.get(Conversation, conversation_id) is None:
        raise HTTPException(status_code=404, detail="Not found")
    items = []
    for row in db.scalars(select(ChatMessage).where(ChatMessage.conversation_id == conversation_id).order_by(ChatMessage.id)):
        if row.role == "user":
            attached = [files.describe(f) for f in (db.get(StoredFile, fid) for fid in row.file_ids or []) if f]
            items.append({"kind": "user", "text": row.payload.get("text", ""), "files": attached})
        elif row.role == "tool" and row.payload.get("name") == "download_file":
            try:
                downloaded = json.loads(row.payload.get("content", ""))
            except ValueError:
                continue
            stored = db.get(StoredFile, downloaded.get("id")) if isinstance(downloaded, dict) else None
            if stored:
                items.append({"kind": "file", "file": files.describe(stored)})
        elif row.role == "assistant":
            if row.payload.get("content", "").strip():
                items.append({"kind": "assistant", "text": row.payload["content"]})
            if row.proposal_id:
                proposal = db.get(Proposal, row.proposal_id)
                if proposal:
                    items.append({"kind": "proposal", "proposal": agent.proposal_out(proposal)})
    return {"id": conversation_id, "items": items}


@router.delete("/conversations/{conversation_id}", status_code=204)
def delete_conversation(conversation_id: int, request: Request, db: Session = Depends(get_db)):
    require_assistant(request)
    db.execute(delete(ChatMessage).where(ChatMessage.conversation_id == conversation_id))
    db.execute(delete(Proposal).where(Proposal.conversation_id == conversation_id, Proposal.status != "applied"))
    db.execute(delete(Conversation).where(Conversation.id == conversation_id))
    db.commit()


# ---------- applying and undo ----------


def _check_change_password(request: Request, password: str) -> None:
    if ASSISTANT_PASSWORD_EVERY_CHANGE:
        verify_password(request, password)


@router.post("/proposals/{proposal_id}/apply")
def apply_proposal(proposal_id: int, body: ApplyIn, request: Request, db: Session = Depends(get_db)):
    require_assistant(request)
    _check_change_password(request, body.password)
    proposal = db.get(Proposal, proposal_id)
    if proposal is None:
        raise HTTPException(status_code=404, detail="Not found")
    if proposal.status != "pending":
        raise HTTPException(status_code=400, detail=f"This change is already {proposal.status}")
    titles = [f"{p['action']} {p.get('section', '')}: {p.get('title', '')}" for p in proposal.preview]
    try:
        revision = content.apply_operations(db, proposal.operations, "; ".join(titles))
    except Exception as err:
        proposal = db.get(Proposal, proposal_id)
        proposal.status = "failed"
        proposal.error = str(err)
        db.commit()
        return agent.proposal_out(proposal)
    proposal.status = "applied"
    proposal.revision_id = revision.id
    db.commit()
    return agent.proposal_out(proposal)


@router.post("/proposals/{proposal_id}/discard")
def discard_proposal(proposal_id: int, request: Request, db: Session = Depends(get_db)):
    require_assistant(request)
    proposal = db.get(Proposal, proposal_id)
    if proposal is None:
        raise HTTPException(status_code=404, detail="Not found")
    if proposal.status == "pending":
        proposal.status = "discarded"
        db.commit()
    return agent.proposal_out(proposal)


@router.post("/proposals/{proposal_id}/undo")
def undo_proposal(proposal_id: int, body: ApplyIn, request: Request, db: Session = Depends(get_db)):
    """Put the site back how it was right before this change (itself undoable)."""
    require_assistant(request)
    _check_change_password(request, body.password)
    proposal = db.get(Proposal, proposal_id)
    if proposal is None or proposal.status != "applied" or proposal.revision_id is None:
        raise HTTPException(status_code=400, detail="Only an applied change can be undone")
    revision = db.get(Revision, proposal.revision_id)
    if revision is None:
        raise HTTPException(status_code=400, detail="That change is too old to undo")
    content.apply_operations(db, [{"action": "restore", "revision_id": revision.id}], f"Undo: {revision.label}")
    proposal.status = "undone"
    db.commit()
    return agent.proposal_out(proposal)


@router.get("/revisions")
def revisions(request: Request, db: Session = Depends(get_db)):
    require_assistant(request)
    rows = db.scalars(select(Revision).order_by(Revision.id.desc()).limit(50))
    return [{"id": r.id, "label": r.label, "created_at": r.created_at} for r in rows]


# ---------- files and memory ----------


@router.post("/files")
async def upload_file(request: Request, file: UploadFile = File(...), db: Session = Depends(get_db)):
    require_assistant(request)
    data = await file.read(files.MAX_ZIP + 1)
    try:
        row = files.save_upload(db, file.filename or "file", data)
    except files.FileError as err:
        raise HTTPException(status_code=400, detail=str(err))
    return files.describe(row)


@router.get("/files")
def list_files(request: Request, db: Session = Depends(get_db)):
    require_assistant(request)
    return [files.describe(r) for r in db.scalars(select(StoredFile).order_by(StoredFile.id.desc()))]


@router.get("/files/{file_id}/content")
def file_content(file_id: int, request: Request, db: Session = Depends(get_db)):
    """The stored file itself, so the chat can show it (images and PDFs). Only while unlocked."""
    require_assistant(request)
    row = db.get(StoredFile, file_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Not found")
    try:
        path = files.content_path(row)
    except files.FileError as err:
        raise HTTPException(status_code=400, detail=str(err))
    media_type = files.mime_for(path)
    headers = {"X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=3600"}
    if media_type != "application/pdf":
        # Files can come from anywhere on the internet: never let one run code on this site.
        headers["Content-Security-Policy"] = "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox"
    return FileResponse(path, media_type=media_type, headers=headers, content_disposition_type="inline", filename=row.original_name)


@router.delete("/files/{file_id}", status_code=204)
def delete_file(file_id: int, request: Request, db: Session = Depends(get_db)):
    require_assistant(request)
    row = db.get(StoredFile, file_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Not found")
    files.remove(db, row)


@router.get("/memories")
def memories(request: Request, db: Session = Depends(get_db)):
    require_assistant(request)
    return [{"id": m.id, "text": m.text, "created_at": m.created_at} for m in db.scalars(select(Memory).order_by(Memory.id))]


@router.delete("/memories/{memory_id}", status_code=204)
def delete_memory(memory_id: int, request: Request, db: Session = Depends(get_db)):
    require_assistant(request)
    db.execute(delete(Memory).where(Memory.id == memory_id))
    db.commit()
