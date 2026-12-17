from typing import Literal

from datetime import datetime

from pydantic import BaseModel, Field, computed_field, field_validator


class Author(BaseModel):
    name: str = ""
    photo: str = ""
    highlight: bool = False


class MediaItem(BaseModel):
    """A figure or a video shown when a publication or project card is opened."""

    image_path: str = ""
    video_url: str = ""
    caption: str = ""

    @field_validator("video_url")
    @classmethod
    def _video(cls, value: str) -> str:
        value = value.strip()
        if value and video_embed(value) is None:
            raise ValueError("Use a YouTube, Vimeo or Google Drive video link")
        return value


class MediaItemOut(MediaItem):
    @computed_field
    @property
    def video_embed(self) -> str:
        return video_embed(self.video_url) or "" if self.video_url else ""


class WithMedia(BaseModel):
    media: list[MediaItem] = Field(default_factory=list)

    @field_validator("media", mode="before")
    @classmethod
    def _no_media(cls, value):
        return value or []  # rows saved before this field existed have no value


class PaperLink(BaseModel):
    publication_id: int
    label: str = ""


class SocialIn(BaseModel):
    label: str = ""
    url: str = ""
    icon_path: str = ""


class SocialOut(SocialIn):
    id: int
    sort_order: int = 0

    model_config = {"from_attributes": True}


class ProfileIn(BaseModel):
    name: str = ""
    site_title: str = ""
    role: str = ""
    location: str = ""
    email: str = ""
    about: list[str] = Field(default_factory=list)
    contact_blurb: str = ""
    calendly_url: str = ""
    accent_mode: str = "random"
    accent_color: str = "#A8326B"
    footer: str = ""
    cv_path: str = ""
    lab_logo_path: str = ""
    university_logo_path: str = ""
    site_mark_path: str = ""
    map_image_path: str = ""
    photos: list[str] = Field(default_factory=list)
    mentorship_intro: str = ""
    courses_intro: str = ""
    hobbies_intro: str = ""
    social_links: list[SocialIn] = Field(default_factory=list)


class ProfileOut(BaseModel):
    id: int
    name: str
    site_title: str
    role: str
    location: str
    email: str
    about: list[str]
    contact_blurb: str
    calendly_url: str
    accent_mode: str
    accent_color: str
    footer: str
    cv_path: str
    lab_logo_path: str
    university_logo_path: str
    site_mark_path: str
    map_image_path: str
    photos: list[str]
    mentorship_intro: str
    courses_intro: str
    hobbies_intro: str

    model_config = {"from_attributes": True}


class NewsIn(BaseModel):
    when_label: str = ""
    text: str = ""
    kind: str = "paper"


class NewsOut(NewsIn):
    id: int
    sort_order: int = 0

    model_config = {"from_attributes": True}


class TopicIn(BaseModel):
    slug: str
    label: str = ""


class TopicOut(TopicIn):
    id: int
    sort_order: int = 0

    model_config = {"from_attributes": True}


class PublicationIn(WithMedia):
    title: str = ""
    tile_title: str = ""
    summary: str = ""
    year: int = 2026
    venue: str = ""
    abstract: str = ""
    color: str = "#A8326B"
    cover_path: str = ""
    authors: list[Author] = Field(default_factory=list)
    topic_slugs: list[str] = Field(default_factory=list)
    pdf_url: str = ""
    live_url: str = ""
    source_url: str = ""


class PublicationOut(PublicationIn):
    id: int
    media: list[MediaItemOut] = Field(default_factory=list)
    sort_order: int = 0

    model_config = {"from_attributes": True}


class ProjectIn(WithMedia):
    title: str = ""
    tile_title: str = ""
    summary: str = ""
    year_label: str = ""
    description: str = ""
    color: str = "#4F46E5"
    cover_path: str = ""
    authors: list[Author] = Field(default_factory=list)
    topic_slugs: list[str] = Field(default_factory=list)
    pdf_url: str = ""
    live_url: str = ""
    source_url: str = ""


class ProjectOut(ProjectIn):
    id: int
    media: list[MediaItemOut] = Field(default_factory=list)
    sort_order: int = 0

    model_config = {"from_attributes": True}


class RecognitionIn(BaseModel):
    image_path: str = ""
    alt: str = ""
    caption: str = ""
    search_text: str = ""


class RecognitionOut(RecognitionIn):
    id: int
    sort_order: int = 0

    @computed_field
    @property
    def video_embed(self) -> str:
        """The player address for the first YouTube or Vimeo link in the caption. Shown instead of the photo."""
        # a Drive link in a caption may just as well be a certificate, so it stays a link
        links = (word for word in self.caption.split() if word.startswith(("http://", "https://")) and "drive.google.com" not in word)
        return next(filter(None, map(video_embed, links)), "")

    model_config = {"from_attributes": True}


class MentorshipIn(BaseModel):
    name: str = ""
    year: str = ""
    degree: str = ""
    school: str = ""
    photo_path: str = ""
    work: str = ""
    outcome: str = ""
    papers: list[PaperLink] = Field(default_factory=list)


class MentorshipOut(MentorshipIn):
    id: int
    sort_order: int = 0

    model_config = {"from_attributes": True}


class PersonIn(BaseModel):
    name: str = ""
    aliases: list[str] = Field(default_factory=list, description="Other spellings of the name in author lists, e.g. 'ML Rahman'")
    photo_path: str = ""
    affiliation: str = ""
    role: str = Field("", description="How they are connected to the owner, e.g. PhD supervisor, Collaborator, Lab mate")
    email: str = Field("", description="Shown on the Team tab, for everyone to see")
    url: str = ""
    hidden: bool = Field(False, description="Leave this person off the Team tab")


class PersonOut(PersonIn):
    id: int
    sort_order: int = 0

    model_config = {"from_attributes": True}


class TeamMember(BaseModel):
    """Someone on the Team tab: a co-author (found in the publications) and/or a people entry."""

    name: str
    photo_path: str = ""
    affiliation: str = ""
    role: str = ""
    url: str = ""
    email: str = ""
    papers: list[int] = Field(default_factory=list)
    projects: list[int] = Field(default_factory=list)
    person_id: int | None = None


class GroupPhotoIn(BaseModel):
    image_path: str = ""
    title: str = Field("", description="Short title, e.g. Temple HCI Lab, 2023")
    description: str = Field("", description="A sentence or two under the title: who, where, when")
    alt: str = Field("", description="What the photo shows, for people who can't see it")
    focus_y: int = Field(50, ge=0, le=100, description="Tall photos are cropped to a wide frame: which height to keep, 0 = top, 100 = bottom")


class GroupPhotoOut(GroupPhotoIn):
    id: int
    sort_order: int = 0

    model_config = {"from_attributes": True}


class BlockIn(BaseModel):
    title: str = ""
    body: str = Field("", description="Text. Blank lines start new paragraphs; **double asterisks** make text bold")
    image_path: str = ""
    image_position: Literal["left", "right", "top"] = "left"
    video_url: str = Field(
        "",
        description="A YouTube or Vimeo link (watch, share, shorts or embed link), or the share link of a Google Drive video that anyone with the link can view; it is shown as an embedded player. Other sites are refused",
    )
    link_url: str = ""
    link_label: str = ""
    placement: Literal["after_about", "pubs", "recog", "proj", "team", "course", "hobby"] = Field(
        "after_about", description="Where the block goes: after_about (below the About section), or inside a tab: pubs, recog, proj, team, course, hobby"
    )
    position: Literal["top", "bottom"] = Field("bottom", description="Inside a tab: above or below the tab's own content")
    show_map: bool = Field(False, description="Put the travel map (the hobby pins) inside this block, above its text, instead of on its own in the Hobbies tab")
    hidden: bool = False


    @field_validator("video_url")
    @classmethod
    def _video(cls, value: str) -> str:
        value = value.strip()
        if value and video_embed(value) is None:
            raise ValueError("Only YouTube, Vimeo or Google Drive video links can be embedded")
        return value


def video_embed(url: str) -> str | None:
    """The safe player address for a YouTube, Vimeo or Google Drive file link, or None for anything else."""
    import re
    from urllib.parse import parse_qs, urlparse

    try:
        parsed = urlparse(url.strip())
    except ValueError:
        return None
    if parsed.scheme not in ("http", "https"):
        return None
    host = (parsed.hostname or "").lower().removeprefix("www.").removeprefix("m.")
    video = None
    if host in ("youtube.com", "youtube-nocookie.com", "music.youtube.com"):
        if parsed.path == "/watch":
            video = (parse_qs(parsed.query).get("v") or [""])[0]
        else:
            found = re.match(r"^/(?:embed|shorts|live|v)/([^/?#]+)", parsed.path)
            video = found.group(1) if found else None
    elif host == "youtu.be":
        video = parsed.path.strip("/").split("/")[0]
    if video is not None:
        return f"https://www.youtube-nocookie.com/embed/{video}" if re.fullmatch(r"[A-Za-z0-9_-]{6,20}", video) else None
    if host == "drive.google.com":
        found = re.match(r"^/file/(?:u/\d+/)?d/([A-Za-z0-9_-]{20,80})(?:/|$)", parsed.path)
        return f"https://drive.google.com/file/d/{found.group(1)}/preview" if found else None
    if host in ("vimeo.com", "player.vimeo.com"):
        found = re.search(r"/(?:video/)?(\d{5,12})(?:$|[/?#])", parsed.path)
        return f"https://player.vimeo.com/video/{found.group(1)}" if found else None
    return None


class BlockOut(BlockIn):
    id: int
    sort_order: int = 0

    @computed_field
    @property
    def video_embed(self) -> str:
        return video_embed(self.video_url) or "" if self.video_url else ""

    model_config = {"from_attributes": True}


class CourseIn(BaseModel):
    code: str = ""
    code_label: str = ""
    color: str = "#2F6FED"
    name: str = ""
    role: str = ""
    term: str = ""
    student_count: str = ""
    description: str = ""
    topics: list[str] = Field(default_factory=list)
    role_note: str = ""
    syllabus_url: str = ""
    materials_url: str = ""


class CourseOut(CourseIn):
    id: int
    sort_order: int = 0

    model_config = {"from_attributes": True}


class HobbyIn(BaseModel):
    place_name: str = ""
    city_label: str = ""
    hobby: str = ""
    caption: str = ""
    color: str = "#818CF8"
    photo_path: str = ""
    x_percent: float = 50
    y_percent: float = 50
    latitude: float | None = Field(None, ge=-90, le=90, description="Where the pin goes on the zoomable map (decimal degrees, e.g. 23.81 for Dhaka)")
    longitude: float | None = Field(None, ge=-180, le=180, description="Decimal degrees, e.g. 90.41 for Dhaka")


class HobbyOut(HobbyIn):
    id: int
    sort_order: int = 0

    model_config = {"from_attributes": True}


class MessageIn(BaseModel):
    name: str
    email: str
    reason: str = "Something else"
    message: str


class MessageOut(BaseModel):
    id: int
    name: str
    email: str
    reason: str
    message: str
    created_at: datetime
    is_read: bool

    model_config = {"from_attributes": True}


class VisitorQuestionOut(BaseModel):
    id: int
    chat_id: str
    question: str
    answer: str
    created_at: datetime
    is_read: bool

    model_config = {"from_attributes": True}


class LoginIn(BaseModel):
    password: str


class ReorderIn(BaseModel):
    ids: list[int]


class SiteOut(BaseModel):
    profile: ProfileOut
    social_links: list[SocialOut]
    news: list[NewsOut]
    topics: list[TopicOut]
    publications: list[PublicationOut]
    projects: list[ProjectOut]
    recognitions: list[RecognitionOut]
    mentorships: list[MentorshipOut]
    people: list[PersonOut] = Field(default_factory=list)
    blocks: list[BlockOut] = Field(default_factory=list)
    group_photos: list[GroupPhotoOut] = Field(default_factory=list)
    team: list[TeamMember] = Field(default_factory=list)
    courses: list[CourseOut]
    hobbies: list[HobbyOut]
    theme: dict = Field(default_factory=dict)
