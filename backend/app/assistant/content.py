"""Site content the assistant can read and change: validation, previews, applying, and undo snapshots."""

import re
from typing import Any, Literal

from pydantic import BaseModel, Field, ValidationError, field_validator
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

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
    Revision,
    SocialLink,
    Theme,
    Topic,
)
from ..schemas import (
    CourseIn,
    HobbyIn,
    BlockIn,
    GroupPhotoIn,
    MentorshipIn,
    NewsIn,
    PersonIn,
    ProfileIn,
    ProjectIn,
    PublicationIn,
    RecognitionIn,
    TopicIn,
)

SECTIONS: dict[str, tuple[Any, type[BaseModel]]] = {
    "news": (NewsItem, NewsIn),
    "topics": (Topic, TopicIn),
    "publications": (Publication, PublicationIn),
    "projects": (Project, ProjectIn),
    "recognitions": (Recognition, RecognitionIn),
    "mentorships": (Mentorship, MentorshipIn),
    "people": (Person, PersonIn),
    "blocks": (Block, BlockIn),
    "group_photos": (GroupPhoto, GroupPhotoIn),
    "courses": (Course, CourseIn),
    "hobbies": (Hobby, HobbyIn),
}

# Which field names a person would recognize an item by, for previews and lists.
LABEL_FIELDS = {
    "news": "text",
    "topics": "label",
    "publications": "title",
    "projects": "title",
    "recognitions": "caption",
    "mentorships": "name",
    "people": "name",
    "blocks": "title",
    "group_photos": "title",
    "courses": "name",
    "hobbies": "place_name",
}

TAB_IDS = ["pubs", "recog", "proj", "team", "course", "hobby"]
TabId = Literal["pubs", "recog", "proj", "team", "course", "hobby"]
OLD_TAB_IDS = {"mentor": "team"}  # the Mentorship tab became the Team tab (mentorships are shown at its bottom)


def _new_tab_ids(settings: dict) -> dict:
    settings = dict(settings)
    for key in ("tab_order", "hidden_tabs"):
        if isinstance(settings.get(key), list):
            settings[key] = list(dict.fromkeys(OLD_TAB_IDS.get(t, t) for t in settings[key]))
    if settings.get("default_tab") in OLD_TAB_IDS:
        settings["default_tab"] = OLD_TAB_IDS[settings["default_tab"]]
    return settings
COLOR = re.compile(r"^(#[0-9a-fA-F]{3,8}|[a-zA-Z]+|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\))$")


class ThemeSettings(BaseModel):
    """Look and layout. Anything left empty uses the design's default."""

    paper: str | None = Field(None, description="Page background color")
    ink: str | None = Field(None, description="Main text color")
    muted: str | None = Field(None, description="Secondary text color")
    soft: str | None = Field(None, description="Faint text color (labels, metadata)")
    line: str | None = Field(None, description="Border color")
    card: str | None = Field(None, description="Card background color")
    link: str | None = Field(None, description="Link color")
    font_body: str | None = Field(None, description="CSS font-family for body text, e.g. 'Inter, sans-serif'")
    font_display: str | None = Field(None, description="CSS font-family for the site title")
    font_mono: str | None = Field(None, description="CSS font-family for small labels")
    font_size: int | None = Field(None, ge=12, le=22, description="Base text size in px (default 15)")
    tab_order: list[TabId] | None = Field(None, description="Order of the work tabs, using ids pubs, recog, proj, team, course, hobby")
    hidden_tabs: list[TabId] | None = Field(None, description="Work tabs to hide")
    default_tab: TabId | None = Field(None, description="Tab that is open when the page loads")
    show_about: bool | None = Field(None, description="Show the About section")
    show_contact: bool | None = Field(None, description="Show the contact card")
    show_news: bool | None = Field(None, description="Show the News list in the side column")
    hobbies_layout: Literal["map", "blocks", "both"] | None = Field(
        None, description="Hobbies tab: map (pins on a map, default), blocks (one stacked card per hobby with photo and story), or both"
    )
    image_zoom: bool | None = Field(None, description="Click an image to open it large, over a blurred background (on unless set to false)")
    image_zoom_blur: int | None = Field(None, ge=0, le=30, description="How much the page behind a zoomed image is blurred, in px (default 8)")
    image_zoom_dim: int | None = Field(None, ge=0, le=95, description="How dark the background behind a zoomed image is, in percent (default 55)")
    custom_css: str | None = Field(None, max_length=20000, description="Extra CSS added after the site's styles")

    model_config = {"extra": "forbid"}

    @field_validator("paper", "ink", "muted", "soft", "line", "card", "link")
    @classmethod
    def check_color(cls, value: str | None) -> str | None:
        if value in (None, ""):
            return None
        value = value.strip()
        if not COLOR.match(value):
            raise ValueError(f"{value!r} is not a CSS color")
        return value

    @field_validator("font_body", "font_display", "font_mono")
    @classmethod
    def check_font(cls, value: str | None) -> str | None:
        if value in (None, ""):
            return None
        if re.search(r"[;{}<>]", value):
            raise ValueError("A font-family may not contain ; { } < >")
        return value.strip()

    @field_validator("custom_css")
    @classmethod
    def check_css(cls, value: str | None) -> str | None:
        if value is not None and re.search(r"</\s*style", value, re.I):
            raise ValueError("custom_css may not contain </style>")
        return value


class ContentChangeError(ValueError):
    pass


# ---------- reading ----------


def row_dict(row) -> dict:
    return {column.name: getattr(row, column.key) for column in row.__table__.columns}


def ordered(db: Session, model):
    return list(db.scalars(select(model).order_by(model.sort_order, model.id)).all())


def get_profile(db: Session) -> Profile:
    profile = db.get(Profile, 1) or db.scalars(select(Profile).limit(1)).first()
    if profile is None:
        profile = Profile(id=1)
        db.add(profile)
        db.flush()
    return profile


def get_theme_row(db: Session) -> Theme:
    theme = db.get(Theme, 1)
    if theme is None:
        theme = Theme(id=1, settings={})
        db.add(theme)
        db.flush()
    return theme


def theme_settings(db: Session) -> dict:
    theme = db.get(Theme, 1)
    return _new_tab_ids(theme.settings or {}) if theme else {}


def profile_dict(db: Session) -> dict:
    data = row_dict(get_profile(db))
    data["social_links"] = [
        {"label": link.label, "url": link.url, "icon_path": link.icon_path} for link in ordered(db, SocialLink)
    ]
    return data


def overview(db: Session) -> dict:
    """A short map of everything on the site, so the model can find ids cheaply."""
    profile = get_profile(db)
    out: dict[str, Any] = {
        "profile": {"name": profile.name, "role": profile.role, "site_title": profile.site_title},
        "theme": theme_settings(db),
    }
    for section, (model, _schema) in SECTIONS.items():
        field = LABEL_FIELDS[section]
        out[section] = [
            {"id": row.id, field: _short(str(getattr(row, field, "")), 90)} for row in ordered(db, model)
        ]
    return out


def section_rows(db: Session, section: str) -> list[dict]:
    if section == "profile":
        return [profile_dict(db)]
    if section == "theme":
        return [theme_settings(db)]
    model, _ = _section(section)
    return [row_dict(row) for row in ordered(db, model)]


def schema_summary() -> str:
    """Field names and types for each section, for the system prompt."""
    lines = []

    def fields(schema: type[BaseModel]) -> str:
        parts = []
        for name, info in schema.model_fields.items():
            annotation = getattr(info.annotation, "__name__", None) or str(info.annotation).replace("typing.", "")
            parts.append(f"{name}: {annotation}")
        return ", ".join(parts)

    lines.append(f"- profile: {fields(ProfileIn)}")
    for section, (_model, schema) in SECTIONS.items():
        lines.append(f"- {section}: {fields(schema)}")
    theme_parts = [f"{name} ({info.description})" for name, info in ThemeSettings.model_fields.items()]
    lines.append("- theme: " + "; ".join(theme_parts))
    return "\n".join(lines)


# ---------- proposing ----------


def _section(section: str):
    if section not in SECTIONS:
        raise ContentChangeError(f"Unknown section {section!r}. Use one of: {', '.join(SECTIONS)}")
    return SECTIONS[section]


def _short(text: str, limit: int = 160) -> str:
    text = " ".join(str(text).split())
    return text if len(text) <= limit else text[: limit - 1] + "…"


def _validation_message(err: ValidationError) -> str:
    parts = []
    for item in err.errors():
        where = ".".join(str(x) for x in item["loc"])
        parts.append(f"{where}: {item['msg']}")
    return "; ".join(parts)


def _diff(before: dict, after: dict) -> list[dict]:
    changes = []
    for key, value in after.items():
        if before.get(key) != value:
            changes.append({"field": key, "before": before.get(key), "after": value})
    return changes


def prepare(db: Session, op: dict) -> tuple[dict, dict]:
    """Validate one operation against the current content.

    Returns (operation to store, preview for the owner). Raises ContentChangeError with a
    message the model can act on.
    """
    action = op.get("action")
    if action in {"create", "update", "delete", "reorder"}:
        section = op.get("section", "")
        model, schema = _section(section)
        label_field = LABEL_FIELDS[section]

        if action == "create":
            data = op.get("data") or {}
            try:
                clean = schema(**data).model_dump()
            except ValidationError as err:
                raise ContentChangeError(_validation_message(err))
            return (
                {"action": "create", "section": section, "data": clean},
                {"action": "create", "section": section, "title": _short(clean.get(label_field, "")), "changes": _diff({}, {k: v for k, v in clean.items() if v not in ("", [], None)})},
            )

        if action in {"update", "delete"}:
            item_id = op.get("id")
            row = db.get(model, item_id) if isinstance(item_id, int) else None
            if row is None:
                raise ContentChangeError(f"No item with id {item_id!r} in {section}. Call get_site_content to see the ids.")
            current = schema(**{k: v for k, v in row_dict(row).items() if k in schema.model_fields}).model_dump()
            title = _short(getattr(row, label_field, ""))
            if action == "delete":
                return (
                    {"action": "delete", "section": section, "id": item_id},
                    {"action": "delete", "section": section, "id": item_id, "title": title, "changes": []},
                )
            changes = op.get("data") or {}
            unknown = [key for key in changes if key not in schema.model_fields]
            if unknown:
                raise ContentChangeError(f"Unknown field(s) for {section}: {', '.join(unknown)}")
            try:
                merged = schema(**{**current, **changes}).model_dump()
            except ValidationError as err:
                raise ContentChangeError(_validation_message(err))
            diff = _diff(current, merged)
            if not diff:
                raise ContentChangeError("That update changes nothing: the values are already the same.")
            return (
                {"action": "update", "section": section, "id": item_id, "data": {d["field"]: d["after"] for d in diff}},
                {"action": "update", "section": section, "id": item_id, "title": title, "changes": diff},
            )

        ids = op.get("ids") or []
        existing = {row.id: row for row in ordered(db, model)}
        if sorted(ids) != sorted(existing):
            raise ContentChangeError(f"reorder needs every id in {section} exactly once: {sorted(existing)}")
        return (
            {"action": "reorder", "section": section, "ids": ids},
            {
                "action": "reorder",
                "section": section,
                "title": f"New order of {section}",
                "changes": [{"field": "order", "before": [_short(getattr(existing[i], label_field), 40) for i in sorted(existing, key=lambda i: (existing[i].sort_order, i))], "after": [_short(getattr(existing[i], label_field), 40) for i in ids]}],
            },
        )

    if action == "profile":
        changes = op.get("data") or {}
        unknown = [key for key in changes if key not in ProfileIn.model_fields]
        if unknown:
            raise ContentChangeError(f"Unknown profile field(s): {', '.join(unknown)}")
        current = ProfileIn(**{k: v for k, v in profile_dict(db).items() if k in ProfileIn.model_fields}).model_dump()
        try:
            merged = ProfileIn(**{**current, **changes}).model_dump()
        except ValidationError as err:
            raise ContentChangeError(_validation_message(err))
        diff = _diff(current, merged)
        if not diff:
            raise ContentChangeError("That profile change changes nothing.")
        return (
            {"action": "profile", "data": {d["field"]: d["after"] for d in diff}},
            {"action": "update", "section": "profile", "title": "Profile", "changes": diff},
        )

    if action == "theme":
        changes = op.get("data") or {}
        current = theme_settings(db)
        try:
            merged = ThemeSettings(**_new_tab_ids({**current, **changes})).model_dump(exclude_none=True)
        except ValidationError as err:
            raise ContentChangeError(_validation_message(err))
        diff = _diff(current, merged) + [
            {"field": key, "before": current[key], "after": None} for key in current if key not in merged
        ]
        if not diff:
            raise ContentChangeError("That theme change changes nothing.")
        return (
            {"action": "theme", "data": merged},
            {"action": "update", "section": "theme", "title": "Look and layout", "changes": diff},
        )

    if action == "restore":
        revision = db.get(Revision, op.get("revision_id"))
        if revision is None:
            raise ContentChangeError(f"No revision {op.get('revision_id')!r}. Call list_revisions.")
        return (
            {"action": "restore", "revision_id": revision.id},
            {"action": "restore", "section": "site", "title": f"Go back to how the site was before: {revision.label}", "changes": []},
        )

    raise ContentChangeError(f"Unknown action {action!r}")


# ---------- applying ----------


def _next_order(db: Session, model) -> int:
    value = db.scalar(select(func.max(model.sort_order)))
    return 0 if value is None else value + 1


def _apply_one(db: Session, op: dict) -> None:
    action = op["action"]
    if action in {"create", "update", "delete", "reorder"}:
        model, schema = _section(op["section"])
        if action == "create":
            db.add(model(**schema(**op["data"]).model_dump(), sort_order=_next_order(db, model)))
        elif action == "update":
            row = db.get(model, op["id"])
            if row is None:
                raise ContentChangeError(f"{op['section']} item {op['id']} no longer exists")
            current = {k: v for k, v in row_dict(row).items() if k in schema.model_fields}
            for key, value in schema(**{**current, **op["data"]}).model_dump().items():
                setattr(row, key, value)
        elif action == "delete":
            row = db.get(model, op["id"])
            if row is not None:
                db.delete(row)
        else:
            for index, item_id in enumerate(op["ids"]):
                row = db.get(model, item_id)
                if row is not None:
                    row.sort_order = index
    elif action == "profile":
        profile = get_profile(db)
        data = dict(op["data"])
        links = data.pop("social_links", None)
        for key, value in data.items():
            setattr(profile, key, value)
        if links is not None:
            db.execute(delete(SocialLink))
            for index, link in enumerate(links):
                db.add(SocialLink(**link, sort_order=index))
    elif action == "theme":
        get_theme_row(db).settings = ThemeSettings(**_new_tab_ids(op["data"])).model_dump(exclude_none=True)
    elif action == "restore":
        revision = db.get(Revision, op["revision_id"])
        if revision is None:
            raise ContentChangeError("That revision no longer exists")
        restore_snapshot(db, revision.snapshot)
    db.flush()


def apply_operations(db: Session, operations: list[dict], label: str) -> Revision:
    """Snapshot the site, then apply every operation in one transaction. Rolls back on any error."""
    revision = Revision(label=_short(label, 280), snapshot=take_snapshot(db))
    db.add(revision)
    db.flush()
    try:
        for op in operations:
            _apply_one(db, op)
    except Exception:
        db.rollback()
        raise
    _trim_revisions(db)
    return revision


# ---------- undo ----------

SNAPSHOT_MODELS = [Profile, SocialLink, NewsItem, Topic, Publication, Project, Recognition, Mentorship, Person, Block, GroupPhoto, Course, Hobby, Theme]
KEEP_REVISIONS = 100


def take_snapshot(db: Session) -> dict:
    get_theme_row(db)
    return {model.__tablename__: [row_dict(row) for row in db.scalars(select(model))] for model in SNAPSHOT_MODELS}


def restore_snapshot(db: Session, snapshot: dict) -> None:
    for model in SNAPSHOT_MODELS:
        rows = snapshot.get(model.__tablename__)
        if rows is None:
            continue
        db.execute(delete(model))
        db.flush()
        for data in rows:
            db.add(model(**data))
    db.flush()


def _trim_revisions(db: Session) -> None:
    ids = list(db.scalars(select(Revision.id).order_by(Revision.id.desc()).offset(KEEP_REVISIONS)))
    if ids:
        db.execute(delete(Revision).where(Revision.id.in_(ids)))
