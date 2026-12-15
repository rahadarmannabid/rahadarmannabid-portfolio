import shutil
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from .database import UPLOAD_DIR
from .models import (
    Course,
    Hobby,
    Mentorship,
    NewsItem,
    Profile,
    Project,
    Publication,
    Recognition,
    SocialLink,
    Topic,
)

ASSETS = Path(__file__).resolve().parents[1] / "seed_assets"

RAHAD = "09e062f246062dcc1e86447031bd2dcb.svg"
STEPHEN = "e6632bf71bdf1a2f5e6a5eb7f167166f.svg"
MEMBER_A = "0c697dd2304e2f4be964573c7e1bc758.svg"
MEMBER_B = "024d8f85feb028eaeb13e4c204d7dc29.svg"
MEMBER_C = "d8851c7c467a7107c3e2b0e6ad7469f6.svg"
MEMBER_D = "fee06d11cbb86a3e017bf8eb43ae79f9.svg"


def media(name: str) -> str:
    src = ASSETS / name
    if not src.exists():
        return ""
    dest = UPLOAD_DIR / name
    if not dest.exists():
        shutil.copy(src, dest)
    return f"/media/{name}"


def author(name: str, photo: str, highlight: bool = False) -> dict:
    return {"name": name, "photo": media(photo), "highlight": highlight}


def team_five() -> list[dict]:
    return [
        author("Rahad Arman Nabid", RAHAD, True),
        author("[Co-author]", MEMBER_A),
        author("Stephen MacNeil", STEPHEN),
        author("[Team member]", MEMBER_B),
        author("[Team member]", MEMBER_C),
    ]


def seed_if_empty(db: Session) -> None:
    if db.scalar(select(Profile.id).limit(1)) is not None:
        return

    db.add(
        Profile(
            name="Rahad Arman Nabid",
            site_title="Rahad's Research Portfolio",
            role="Ph.D. Student, Temple University",
            location="Temple HCI Lab, Philadelphia",
            email="rahad.arman.nabid@temple.edu",
            about=[
                "I'm a 4th-year Ph.D. student at Temple University, working with Dr. Stephen MacNeil in the Temple HCI Lab. I study how AI tools can support learning, with a recent focus on how LLM-generated questions and active replay shape young children's comprehension and engagement.",
                "[Add a sentence about your background, methods, or what you hope your research changes.]",
            ],
            contact_blurb="I'm always happy to talk about **research collaborations**, **study participation**, or **mentoring**. Book a time on my calendar, or send me a quick message.",
            calendly_url="",
            accent_mode="random",
            accent_color="#A8326B",
            footer="© 2026 Rahad Arman Nabid · Temple HCI Lab",
            site_mark_path=media("e5a1eff7e554e770fd6f0af9b3047b56.svg"),
            map_image_path=media("036ef358fbfce336c4a6b6d3e57477a4.png"),
            photos=[
                media("e5a1eff7e554e770fd6f0af9b3047b56.svg"),
                media("391b1fe1396c078e261723beba411973.svg"),
                media("036fb3ea9f2341586e0ff98d30cca0da.svg"),
            ],
            mentorship_intro="",
            courses_intro="",
            hobbies_intro="",
        )
    )

    socials = [
        ("Google Scholar", "61ab528dce7e6718170c23b6753e715b.png"),
        ("GitHub", "d97608e5d6d3b29b07deaad3ff1879e9.png"),
        ("Twitter", "c3dd726eb639142fe47fbac37fb32a4d.png"),
        ("LinkedIn", "6871be1d26eb5f68d0f7b47cc930e339.png"),
    ]
    for i, (label, icon) in enumerate(socials):
        db.add(SocialLink(label=label, url="", icon_path=media(icon), sort_order=i))

    news = [
        ("MAR 2026", "IRB approval for our study on LLM-generated questions and active replay with children.", "shield"),
        ("[MMM YYYY]", "[Paper accepted at a venue.]", "paper"),
        ("[MMM YYYY]", "[Talk or presentation.]", "talk"),
        ("[MMM YYYY]", "[Award or recognition.]", "shield"),
        ("[MMM YYYY]", "[New project or collaboration.]", "paper"),
    ]
    for i, (when, text, kind) in enumerate(news):
        db.add(NewsItem(when_label=when, text=text, kind=kind, sort_order=i))

    topics = [
        ("ai", "Learning with AI"),
        ("cci", "Child-Computer Interaction"),
        ("hai", "Human-AI Interaction"),
        ("edtech", "Educational Technologies"),
        ("cs", "Computing Education"),
    ]
    for i, (slug, label) in enumerate(topics):
        db.add(Topic(slug=slug, label=label, sort_order=i))

    db.add(
        Publication(
            title="AI Training for Students & Educators",
            tile_title="AI Training for Students & Educators",
            summary="[One-line summary: what the project does and who it is for.]",
            year=2025,
            venue="[Venue] 2025",
            abstract="[Paste the paper's abstract here. A few sentences on the problem, what you built or studied, how you evaluated it, and the main findings.]",
            color="#A8326B",
            cover_path=media("622f8abbc0d5cd5ad3c62a5fbf0e4975.gif"),
            authors=team_five(),
            topic_slugs=["ai", "hai", "edtech", "cs"],
            sort_order=0,
        )
    )
    db.add(
        Publication(
            title="LLM-Generated Questions and Active Replay for Children's Comprehension",
            tile_title="Active Replay",
            summary="Children revisit key moments of a story while LLM-generated questions guide their thinking.",
            year=2026,
            venue="[In progress · 2026]",
            abstract="Children increasingly learn from stories and videos on screens, but passive viewing does not always lead to understanding. This study explores whether questions generated by large language models, combined with active replay that lets children revisit key moments, can improve comprehension and engagement. [Add study design, participants, and findings.]",
            color="#17645A",
            cover_path=media("2a9a5e1b0ddfffaa8882c323e5bc7b5a.gif"),
            authors=[
                author("Rahad Arman Nabid", RAHAD, True),
                author("[Co-author]", MEMBER_D),
                author("Stephen MacNeil", STEPHEN),
                author("[Team member]", MEMBER_A),
            ],
            topic_slugs=["ai", "cci", "edtech"],
            sort_order=1,
        )
    )

    projects = [
        {
            "title": "Story Buddy: A Conversational Reading Companion for Kids",
            "tile_title": "Story Buddy",
            "summary": "A reading companion that asks kids questions as the story unfolds.",
            "year_label": "[Demo project · Year]",
            "description": "[Demo] A tablet app that reads picture books aloud and pauses to ask open-ended questions. [Replace with your own project description.]",
            "color": "#4F46E5",
            "cover": "7964092cf2c0fa136637eed713555a45.gif",
            "topics": ["ai", "cci", "edtech"],
        },
        {
            "title": "CodeQuest: LLM Hints for Novice Programmers",
            "tile_title": "CodeQuest",
            "summary": "Step-by-step coding hints for first-year programmers.",
            "year_label": "[Demo project · Year]",
            "description": "[Demo] A programming practice tool that gives graduated, LLM-generated hints instead of full solutions. [Replace with your own project description.]",
            "color": "#B4441B",
            "cover": "090f2299080ab83d318d5210670e18dd.gif",
            "topics": ["ai", "hai", "cs"],
        },
        {
            "title": "Classroom Insights: A Teacher Dashboard for AI-Assisted Learning",
            "tile_title": "Classroom Insights",
            "summary": "A teacher dashboard showing how students engage with AI tools.",
            "year_label": "[Demo project · Year]",
            "description": "[Demo] A dashboard that summarizes how students use AI tools in class, so teachers can spot who needs help. [Replace with your own project description.]",
            "color": "#1E6E80",
            "cover": "ab83457fcf9a4ba8ebf26f3cbedbe0c2.gif",
            "topics": ["hai", "edtech"],
        },
    ]
    for i, item in enumerate(projects):
        db.add(
            Project(
                title=item["title"],
                tile_title=item["tile_title"],
                summary=item["summary"],
                year_label=item["year_label"],
                description=item["description"],
                color=item["color"],
                cover_path=media(item["cover"]),
                authors=team_five(),
                topic_slugs=item["topics"],
                sort_order=i,
            )
        )

    recognitions = [
        ("67f81ced92d03de543a91f6072db780c.svg", "Demo image: a trophy on a stage", "[Caption: e.g. Receiving the [award name] at [event], [year].]", "award trophy stage recognition"),
        ("14af0deaecce0b7e60f1943fbb7027a8.svg", "Demo image: two people working at laptops at a hackathon", "[Caption: e.g. Our team at [hackathon or event], [year].]", "hackathon team event laptops"),
        ("d1a211d16d88f6f386f365bd810cac35.svg", "Demo image: a certificate with a gold medal", "[Caption: e.g. [Fellowship or best paper] certificate from [organization].]", "fellowship best paper certificate medal"),
        ("0089628d7815a761bf4e697c76ddb958.svg", "Demo image: a speaker at a podium beside a presentation screen", "[Caption: e.g. Presenting our paper at [conference], [year].]", "presenting paper conference talk speaker"),
    ]
    for i, (image, alt, caption, search) in enumerate(recognitions):
        db.add(Recognition(image_path=media(image), alt=alt, caption=caption, search_text=search, sort_order=i))

    mentees = [
        ("[Student Name]", "2026", "BS Computer Science", "Temple University", RAHAD, "[What they worked on, e.g. designing LLM-generated questions for young readers.]", "", [{"publication_id": 2, "label": "[C.2]"}]),
        ("[Student Name]", "2025", "BS Information Science", "Temple University", STEPHEN, "[What they worked on, e.g. running study sessions and coding interview data.]", "", [{"publication_id": 1, "label": "[C.1]"}]),
        ("[Student Name]", "2025", "MS Computer Science", "Temple University", MEMBER_A, "[What they worked on, e.g. building the active replay video player.]", "", [{"publication_id": 1, "label": "[C.1]"}, {"publication_id": 2, "label": "[C.2]"}]),
        ("[Student Name]", "2024", "High School Intern", "[School Name]", MEMBER_B, "[What they worked on, e.g. prototyping a story-reading interface.]", "[Research outcome or next step]", []),
    ]
    for i, row in enumerate(mentees):
        db.add(
            Mentorship(
                name=row[0],
                year=row[1],
                degree=row[2],
                school=row[3],
                photo_path=media(row[4]),
                work=row[5],
                outcome=row[6],
                papers=row[7],
                sort_order=i,
            )
        )

    courses = [
        ("HCI", "[Course code]", "#2F6FED", "Human-Computer Interaction", "Teaching Assistant", "[Term Year]", "[## students]", "[Course description: e.g. An introduction to designing, prototyping, and evaluating interactive systems with people in mind.]", ["User research", "Prototyping", "Usability testing", "Accessibility"], "[Led weekly labs on prototyping and usability testing; mentored student design projects.]"),
        ("CS1", "[Course code]", "#B4441B", "Introduction to Programming", "Teaching Assistant", "[Term Year]", "[## students]", "[Course description: e.g. A first course in programming covering problem solving, control flow, functions, and basic data structures.]", ["Variables & loops", "Functions", "Debugging", "Data structures"], "[Held office hours, graded assignments, and ran review sessions for first-year programmers.]"),
        ("AI", "[Course code]", "#17645A", "[Course name, e.g. AI in Education]", "[Guest Lecturer]", "[Term Year]", "[## students]", "[Course description: e.g. How artificial intelligence is changing teaching and learning, from tutoring systems to generative AI.]", ["Generative AI", "Learning sciences", "Ethics", "Design for kids"], "[Gave a lecture on designing LLM-powered learning tools for children.]"),
    ]
    for i, row in enumerate(courses):
        db.add(
            Course(
                code=row[0],
                code_label=row[1],
                color=row[2],
                name=row[3],
                role=row[4],
                term=row[5],
                student_count=row[6],
                description=row[7],
                topics=row[8],
                role_note=row[9],
                sort_order=i,
            )
        )

    places = [
        ("Philadelphia, USA", "Philadelphia", "City photography", "[Demo] Evening photo walks around Center City. Replace with your own photo and story.", "#818CF8", "3c617a9102d8a05170a9231509f3755b.jpg", 29.12, 28.61),
        ("Tokyo, Japan", "Tokyo", "Cherry blossom season", "[Demo] Chasing cherry blossoms and trying every ramen shop I could find. Replace with your own photo and story.", "#F59E5B", "3a37ba78f13762faebd467e37856912f.jpg", 88.80, 31.66),
        ("Paris, France", "Paris", "Sketching by the river", "[Demo] Sketching bridges along the Seine. Replace with your own photo and story.", "#D46BD8", "f36824a80f01d7a2bba91816154cee3b.jpg", 50.65, 22.24),
        ("Cape Town, South Africa", "Cape Town", "Hiking", "[Demo] Sunrise hike up Table Mountain. Replace with your own photo and story.", "#E879C9", "f1588b4f3f33a54b9b2d19f1bdb051ef.jpg", 55.12, 81.37),
        ("Sydney, Australia", "Sydney", "Surfing", "[Demo] First (and very wobbly) surf lesson at the beach. Replace with your own photo and story.", "#F5B301", "51c416e25c68975b70501941f2746442.jpg", 92.00, 81.34),
        ("Rio de Janeiro, Brazil", "Rio de Janeiro", "Sunset views", "[Demo] Watching the sunset over the hills. Replace with your own photo and story.", "#8B8CF8", "d5f581c41f6705eb848d4ebacba3780c.jpg", 38.00, 73.50),
    ]
    for i, row in enumerate(places):
        db.add(
            Hobby(
                place_name=row[0],
                city_label=row[1],
                hobby=row[2],
                caption=row[3],
                color=row[4],
                photo_path=media(row[5]),
                x_percent=row[6],
                y_percent=row[7],
                sort_order=i,
            )
        )

    db.commit()
