import type { Publication, Project, Recognition, Site, Topic } from "./types";

function includes(text: string, query: string) {
  return !query || text.toLowerCase().includes(query);
}

function topicLabels(slugs: string[], topics: Topic[]) {
  return slugs.map((slug) => topics.find((topic) => topic.slug === slug)?.label || slug);
}

/**
 * Short paper tags such as CC1 and CC2, by publication id: the code in brackets in the topic's name, e.g.
 * "Code Completion (CC)", and a number. The last paper in the list (the oldest) is 1, so a new paper
 * added at the top gets the next number and the others keep theirs.
 */
export function paperTags(site: Site): Record<number, string[]> {
  const tags: Record<number, string[]> = {};
  for (const topic of site.topics) {
    const code = topic.label.match(/\(([^()]+)\)\s*$/)?.[1].trim();
    if (!code) continue;
    const papers = site.publications.filter((item) => item.topic_slugs.includes(topic.slug));
    papers.forEach((item, index) => (tags[item.id] ||= []).push(`${code}${papers.length - index}`));
  }
  return tags;
}

export function publicationText(item: Publication, topics: Topic[], tags: string[] = []) {
  return [
    ...tags,
    item.title,
    item.tile_title,
    item.summary,
    item.venue,
    item.abstract,
    String(item.year),
    ...item.media.map((entry) => entry.caption),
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
    ...item.media.map((entry) => entry.caption),
    ...item.authors.map((author) => author.name),
    ...topicLabels(item.topic_slugs, topics),
  ].join(" ");
}

export function recognitionText(item: Recognition) {
  return [item.caption, item.alt, item.search_text].join(" ");
}

export function matchCounts(site: Site, rawQuery: string) {
  const query = rawQuery.trim().toLowerCase();
  const tags = paperTags(site);
  return {
    pubs: site.publications.filter((item) => includes(publicationText(item, site.topics, tags[item.id]), query)).length,
    proj: site.projects.filter((item) => includes(projectText(item, site.topics), query)).length,
    recog: site.recognitions.filter((item) => includes(recognitionText(item), query)).length,
  };
}
