import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, Request, Response, UploadFile
from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..auth import COOKIE, MAX_AGE, issue_token, require_admin, verify_password
from ..database import UPLOAD_DIR, get_db
from ..models import (
    Course,
    Hobby,
    Mentorship,
    Person,
    Block,
    GroupPhoto,
    Message,
    NewsItem,
    Profile,
    Project,
    Publication,
    Recognition,
    SocialLink,
    Topic,
    VisitorQuestion,
)
from ..schemas import (
    CourseIn,
    CourseOut,
    HobbyIn,
    HobbyOut,
    LoginIn,
    MentorshipIn,
    MentorshipOut,
    PersonIn,
    PersonOut,
    BlockIn,
    BlockOut,
    GroupPhotoIn,
    GroupPhotoOut,
    MessageOut,
    NewsIn,
    NewsOut,
    ProfileIn,
    ProfileOut,
    ProjectIn,
    ProjectOut,
    PublicationIn,
    PublicationOut,
    RecognitionIn,
    RecognitionOut,
    ReorderIn,
    TopicIn,
    TopicOut,
    VisitorQuestionOut,
)

router = APIRouter(prefix="/api/admin")
ALLOWED = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".pdf"}


def next_order(db: Session, model) -> int:
    value = db.scalar(select(func.max(model.sort_order)))
    return 0 if value is None else value + 1


def create_item(db: Session, model, payload):
    row = model(**payload.model_dump(), sort_order=next_order(db, model))
    db.add(row)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=400, detail="That value is already used")
    db.refresh(row)
    return row


def update_item(db: Session, model, item_id: int, payload):
    row = db.get(model, item_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Not found")
    for key, value in payload.model_dump().items():
        setattr(row, key, value)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=400, detail="That value is already used")
    db.refresh(row)
    return row


def remove_item(db: Session, model, item_id: int) -> None:
    row = db.get(model, item_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Not found")
    db.delete(row)
    db.commit()


def reorder_items(db: Session, model, ids: list[int]) -> None:
    for index, item_id in enumerate(ids):
        row = db.get(model, item_id)
        if row is not None:
            row.sort_order = index
    db.commit()


@router.post("/login")
def login(body: LoginIn, request: Request, response: Response):
    verify_password(request, body.password)
    response.set_cookie(COOKIE, issue_token(), httponly=True, samesite="lax", max_age=MAX_AGE, path="/")
    return {"ok": True}


@router.post("/logout")
def logout(response: Response):
    response.delete_cookie(COOKIE, path="/")
    return {"ok": True}


@router.get("/me")
def me(request: Request):
    require_admin(request)
    return {"ok": True}


@router.put("/profile", response_model=ProfileOut)
def update_profile(body: ProfileIn, request: Request, db: Session = Depends(get_db)):
    require_admin(request)
    profile = db.get(Profile, 1) or db.scalars(select(Profile).limit(1)).first()
    if profile is None:
        profile = Profile()
        db.add(profile)
    data = body.model_dump()
    links = data.pop("social_links")
    for key, value in data.items():
        setattr(profile, key, value)
    db.flush()
    db.execute(delete(SocialLink))
    for index, link in enumerate(links):
        db.add(SocialLink(**link, sort_order=index))
    db.commit()
    db.refresh(profile)
    return profile


@router.post("/upload")
async def upload(request: Request, file: UploadFile = File(...)):
    require_admin(request)
    suffix = Path(file.filename or "").suffix.lower()
    if suffix not in ALLOWED:
        raise HTTPException(status_code=400, detail="Use a PNG, JPG, GIF, WEBP, SVG, or PDF")
    data = await file.read()
    if len(data) > 15 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File is larger than 15 MB")
    name = f"{uuid.uuid4().hex}{suffix}"
    (UPLOAD_DIR / name).write_bytes(data)
    return {"url": f"/media/{name}", "filename": name}


@router.get("/messages", response_model=list[MessageOut])
def list_messages(request: Request, db: Session = Depends(get_db)):
    require_admin(request)
    return list(db.scalars(select(Message).order_by(Message.created_at.desc())).all())


@router.post("/messages/{item_id}/read", response_model=MessageOut)
def read_message(item_id: int, request: Request, db: Session = Depends(get_db)):
    require_admin(request)
    row = db.get(Message, item_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Not found")
    row.is_read = True
    db.commit()
    db.refresh(row)
    return row


@router.delete("/messages/{item_id}", status_code=204)
def delete_message(item_id: int, request: Request, db: Session = Depends(get_db)):
    require_admin(request)
    remove_item(db, Message, item_id)


@router.get("/questions", response_model=list[VisitorQuestionOut])
def list_questions(request: Request, db: Session = Depends(get_db)):
    """What visitors asked the chat, newest first."""
    require_admin(request)
    return list(db.scalars(select(VisitorQuestion).order_by(VisitorQuestion.id.desc()).limit(1000)).all())


@router.post("/questions/read", status_code=204)
def read_questions(body: ReorderIn, request: Request, db: Session = Depends(get_db)):
    """Mark the given questions as read."""
    require_admin(request)
    db.execute(update(VisitorQuestion).where(VisitorQuestion.id.in_(body.ids)).values(is_read=True))
    db.commit()


@router.delete("/questions/{item_id}", status_code=204)
def delete_question(item_id: int, request: Request, db: Session = Depends(get_db)):
    require_admin(request)
    remove_item(db, VisitorQuestion, item_id)


def register(path: str, model, schema_in, schema_out):
    @router.get(path, response_model=list[schema_out])
    def list_rows(request: Request, db: Session = Depends(get_db)):
        require_admin(request)
        return list(db.scalars(select(model).order_by(model.sort_order, model.id)).all())

    @router.post(path, response_model=schema_out)
    def create_row(body: schema_in, request: Request, db: Session = Depends(get_db)):
        require_admin(request)
        return create_item(db, model, body)

    @router.put(path + "/{item_id}", response_model=schema_out)
    def update_row(item_id: int, body: schema_in, request: Request, db: Session = Depends(get_db)):
        require_admin(request)
        return update_item(db, model, item_id, body)

    @router.delete(path + "/{item_id}", status_code=204)
    def delete_row(item_id: int, request: Request, db: Session = Depends(get_db)):
        require_admin(request)
        remove_item(db, model, item_id)

    @router.post(path + "/reorder", status_code=204)
    def reorder(body: ReorderIn, request: Request, db: Session = Depends(get_db)):
        require_admin(request)
        reorder_items(db, model, body.ids)

    list_rows.__name__ = f"list_{path.strip('/')}"
    create_row.__name__ = f"create_{path.strip('/')}"
    update_row.__name__ = f"update_{path.strip('/')}"
    delete_row.__name__ = f"delete_{path.strip('/')}"
    reorder.__name__ = f"reorder_{path.strip('/')}"


register("/news", NewsItem, NewsIn, NewsOut)
register("/topics", Topic, TopicIn, TopicOut)
register("/publications", Publication, PublicationIn, PublicationOut)
register("/projects", Project, ProjectIn, ProjectOut)
register("/recognitions", Recognition, RecognitionIn, RecognitionOut)
register("/mentorships", Mentorship, MentorshipIn, MentorshipOut)
register("/people", Person, PersonIn, PersonOut)
register("/blocks", Block, BlockIn, BlockOut)
register("/group_photos", GroupPhoto, GroupPhotoIn, GroupPhotoOut)
register("/courses", Course, CourseIn, CourseOut)
register("/hobbies", Hobby, HobbyIn, HobbyOut)
