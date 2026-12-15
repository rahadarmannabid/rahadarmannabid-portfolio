import type { Publication, Project, Recognition, Site, Topic } from "./types";

function includes(text: string, query: string) {
  return !query || text.toLowerCase().includes(query);
}

function topicLabels(slugs: string[], topics: Topic[]) {
  return slugs.map((slug) => topics.find((topic) => topic.slug === slug)?.label || slug);
}

export function publicationText(item: Publication, topics: Topic[]) {
  return [
    item.title,
    item.tile_title,
    item.summary,
    item.venue,
    item.abstract,
    String(item.year),
    ...item.authors.map((author) => author.name),
    ...topicLabels(item.topic_slugs, topics),
  ].join(" ");
}

export function projectText(item: Project, topics: Topic[]) {
  return [
    item.title,
    item.tile_title,
    item.summary,
    item.year_label,
    item.description,
    ...item.authors.map((author) => author.name),
    ...topicLabels(item.topic_slugs, topics),
  ].join(" ");
}

export function recognitionText(item: Recognition) {
  return [item.caption, item.alt, item.search_text].join(" ");
}

export function matchCounts(site: Site, rawQuery: string) {
  const query = rawQuery.trim().toLowerCase();
  return {
    pubs: site.publications.filter((item) => includes(publicationText(item, site.topics), query)).length,
    proj: site.projects.filter((item) => includes(projectText(item, site.topics), query)).length,
    recog: site.recognitions.filter((item) => includes(recognitionText(item), query)).length,
  };
}
