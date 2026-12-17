"""The Team tab: everyone the owner has written papers or built projects with, found in the author lists.

Nobody has to be added by hand: a new co-author on a publication shows up on the Team tab. A row in
the people table adds details (photo, affiliation, role, email, link), merges spellings of the same name
(aliases), hides someone (hidden), or adds a lab member who has no paper yet.
"""

import re

from .models import Person, Profile, Project, Publication
from .schemas import TeamMember


def name_key(name: str) -> str:
    """'Ian T. Applebaum' and 'ian t applebaum' match; punctuation and spacing don't matter."""
    return " ".join(re.sub(r"[.,'’\-_()]", " ", name or "").lower().split())


def _is_placeholder(name: str) -> bool:
    return not name.strip() or name.strip().startswith("[")


def _same_middle(a: str, b: str) -> bool:
    """True if the middle names agree: one has none, or they match word by word (an initial matches its word)."""
    left, right = name_key(a).split()[1:-1], name_key(b).split()[1:-1]
    if not left or not right:
        return True
    if len(left) != len(right):
        return False
    return all(x == y or (len(x) == 1 and y.startswith(x)) or (len(y) == 1 and x.startswith(y)) for x, y in zip(left, right))


def build_team(profile: Profile, publications: list[Publication], projects: list[Project], people: list[Person]) -> list[TeamMember]:
    owner = {name_key(profile.name)}
    by_key: dict[str, Person] = {}
    for person in people:
        for alias in [person.name, *(person.aliases or [])]:
            if name_key(alias):
                by_key[name_key(alias)] = person

    members: dict[str, dict] = {}

    def add(author: dict, field: str, item_id: int) -> None:
        name = str(author.get("name", ""))
        key = name_key(name)
        if _is_placeholder(name) or author.get("highlight") or key in owner:
            return  # the owner (marked with highlight) is not their own teammate
        person = by_key.get(key)
        slot = f"person-{person.id}" if person else key
        member = members.setdefault(slot, {"name": person.name if person else name, "person": person, "photo": "", "papers": [], "projects": []})
        if not member["photo"] and author.get("photo"):
            member["photo"] = author["photo"]
        if item_id not in member[field]:
            member[field].append(item_id)

    for publication in publications:
        for author in publication.authors or []:
            add(author, "papers", publication.id)
    for project in projects:
        for author in project.authors or []:
            add(author, "projects", project.id)
    for person in people:  # lab members without a paper yet
        members.setdefault(f"person-{person.id}", {"name": person.name, "person": person, "photo": "", "papers": [], "projects": []})

    # The same person written with and without a middle name ("Rachel Louise Rossetti" / "Rachel Rossetti",
    # "Ian T Applebaum" / "Ian Tyler Applebaum"). Two different middle names are two different people.
    groups: dict[tuple, list[str]] = {}
    for slot in sorted(members, key=lambda k: (members[k]["person"] is None, -len(members[k]["name"]))):
        parts = name_key(members[slot]["name"]).split()
        if len(parts) < 2 or len(parts[0]) < 2:
            continue
        group = groups.setdefault((parts[0], parts[-1]), [])
        target = next((kept for kept in group if _same_middle(members[kept]["name"], members[slot]["name"])), None)
        if target is None or (members[target]["person"] is not None and members[slot]["person"] is not None):
            group.append(slot)
            continue
        keep, other = members[target], members.pop(slot)
        keep["photo"] = keep["photo"] or other["photo"]
        keep["papers"] += [p for p in other["papers"] if p not in keep["papers"]]
        keep["projects"] += [p for p in other["projects"] if p not in keep["projects"]]

    team = []
    for member in members.values():
        person = member["person"]
        if person is not None and (person.hidden or _is_placeholder(person.name)):
            continue
        team.append(
            {
                "member": TeamMember(
                    name=member["name"],
                    photo_path=(person.photo_path if person else "") or member["photo"],
                    affiliation=person.affiliation if person else "",
                    role=person.role if person else "",
                    url=person.url if person else "",
                    email=person.email if person else "",
                    papers=member["papers"],
                    projects=member["projects"],
                    person_id=person.id if person else None,
                ),
                # Most shared papers first, then most shared projects. Ties: people with a details row, in the order set there, then by name.
                "order": (
                    -len(member["papers"]),
                    -len(member["projects"]),
                    (0, person.sort_order, person.id) if person else (1, 0, 0),
                    member["name"].lower(),
                ),
            }
        )
    team.sort(key=lambda entry: entry["order"])
    return [entry["member"] for entry in team]
