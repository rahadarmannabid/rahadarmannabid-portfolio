import hashlib
import json

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..assistant.content import _apply_one as apply_one, theme_settings
from ..assistant.screenshot import preview_operations
from ..database import get_db
from ..team import build_team
from ..models import (
    Course,
    Hobby,
    Block,
    GroupPhoto,
    Mentorship,
    NewsItem,
    Person,
    Profile,
    Project,
    Publication,
    Recognition,
    SocialLink,
    Topic,
)
from ..schemas import MessageIn, MessageOut, SiteOut
from ..models import Message

router = APIRouter(prefix="/api")


def ordered(db: Session, model):
    return list(db.scalars(select(model).order_by(model.sort_order, model.id)).all())


def build_site(db: Session) -> SiteOut:
    profile = db.get(Profile, 1)
    if profile is None:
        profile = db.scalars(select(Profile).limit(1)).first()
    if profile is None:
        raise HTTPException(status_code=404, detail="Site is not ready")
    publications = ordered(db, Publication)
    projects = ordered(db, Project)
    people = ordered(db, Person)
    return SiteOut(
        profile=profile,
        social_links=ordered(db, SocialLink),
        news=ordered(db, NewsItem),
        topics=ordered(db, Topic),
        publications=publications,
        projects=projects,
        recognitions=ordered(db, Recognition),
        mentorships=ordered(db, Mentorship),
        people=people,
        blocks=ordered(db, Block),  # hidden ones are left off the page by the frontend
        group_photos=ordered(db, GroupPhoto),
        team=build_team(profile, publications, projects, people),
        courses=ordered(db, Course),
        hobbies=ordered(db, Hobby),
        theme=theme_settings(db),
    )


def site_version(db: Session) -> str:
    """A short fingerprint of everything visitors see. It changes whenever any content changes."""
    data = SiteOut.model_validate(build_site(db), from_attributes=True).model_dump(mode="json")
    return hashlib.sha1(json.dumps(data, sort_keys=True).encode()).hexdigest()[:16]


@router.get("/site/version")
def get_site_version(response: Response, db: Session = Depends(get_db)):
    """Open pages ask this now and then, and reload the content when it changed."""
    response.headers["Cache-Control"] = "no-store"
    return {"version": site_version(db)}


@router.get("/site", response_model=SiteOut)
def get_site(response: Response, preview: str | None = None, db: Session = Depends(get_db)):
    response.headers["Cache-Control"] = "no-store"  # every visitor always gets the latest content
    if not preview:
        return build_site(db)
    operations = preview_operations(preview)
    if operations is None:
        raise HTTPException(status_code=410, detail="This preview has expired")
    # Show the site as it would look with the proposed changes, then throw the changes away.
    try:
        for op in operations:
            apply_one(db, op)
        return build_site(db)
    finally:
        db.rollback()


@router.post("/messages", response_model=MessageOut)
def create_message(body: MessageIn, db: Session = Depends(get_db)):
    name = body.name.strip()
    email = body.email.strip()
    message = body.message.strip()
    if not name or not email or not message:
        raise HTTPException(status_code=400, detail="Name, email, and message are required")
    reason = body.reason.strip() or "Something else"
    row = Message(name=name, email=email, reason=reason, message=message)
    db.add(row)
    db.commit()
    db.refresh(row)
    return row
