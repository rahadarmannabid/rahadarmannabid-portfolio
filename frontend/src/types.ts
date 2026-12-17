export type Author = { name: string; photo: string; highlight: boolean };

export type MediaItem = { image_path: string; video_url: string; caption: string; video_embed?: string };

export type PaperLink = { publication_id: number; label: string };

export type Profile = {
  id: number;
  name: string;
  site_title: string;
  role: string;
  location: string;
  email: string;
  about: string[];
  contact_blurb: string;
  calendly_url: string;
  accent_mode: "random" | "fixed" | string;
  accent_color: string;
  footer: string;
  cv_path: string;
  lab_logo_path: string;
  university_logo_path: string;
  site_mark_path: string;
  map_image_path: string;
  photos: string[];
  mentorship_intro: string;
  courses_intro: string;
  hobbies_intro: string;
};

export type SocialLink = {
  id: number;
  label: string;
  url: string;
  icon_path: string;
  sort_order: number;
};

export type NewsItem = {
  id: number;
  when_label: string;
  text: string;
  kind: "paper" | "shield" | "talk" | string;
  sort_order: number;
};

export type Topic = { id: number; slug: string; label: string; sort_order: number };

export type Publication = {
  id: number;
  title: string;
  tile_title: string;
  summary: string;
  year: number;
  venue: string;
  abstract: string;
  color: string;
  cover_path: string;
  authors: Author[];
  topic_slugs: string[];
  pdf_url: string;
  live_url: string;
  source_url: string;
  media: MediaItem[];
  sort_order: number;
};

export type Project = {
  id: number;
  title: string;
  tile_title: string;
  summary: string;
  year_label: string;
  description: string;
  color: string;
  cover_path: string;
  authors: Author[];
  topic_slugs: string[];
  pdf_url: string;
  live_url: string;
  source_url: string;
  media: MediaItem[];
  sort_order: number;
};

export type GroupPhoto = {
  id: number;
  image_path: string;
  title: string;
  description: string;
  alt: string;
  focus_y: number;
  sort_order: number;
};

export type Recognition = {
  id: number;
  image_path: string;
  alt: string;
  caption: string;
  video_embed?: string;
  search_text: string;
  sort_order: number;
};

export type Block = {
  id: number;
  title: string;
  body: string;
  image_path: string;
  image_position: "left" | "right" | "top";
  video_url: string;
  video_embed?: string;
  link_url: string;
  link_label: string;
  placement: "after_about" | TabId;
  position: "top" | "bottom";
  show_map?: boolean;
  hidden: boolean;
  sort_order: number;
};

export type Person = {
  id: number;
  name: string;
  aliases: string[];
  photo_path: string;
  affiliation: string;
  role: string;
  email: string;
  url: string;
  hidden: boolean;
  sort_order: number;
};

export type TeamMember = {
  name: string;
  photo_path: string;
  affiliation: string;
  role: string;
  email: string;
  url: string;
  papers: number[];
  projects: number[];
  person_id: number | null;
};

export type Mentorship = {
  id: number;
  name: string;
  year: string;
  degree: string;
  school: string;
  photo_path: string;
  work: string;
  outcome: string;
  papers: PaperLink[];
  sort_order: number;
};

export type Course = {
  id: number;
  code: string;
  code_label: string;
  color: string;
  name: string;
  role: string;
  term: string;
  student_count: string;
  description: string;
  topics: string[];
  role_note: string;
  syllabus_url: string;
  materials_url: string;
  sort_order: number;
};

export type Hobby = {
  id: number;
  place_name: string;
  city_label: string;
  hobby: string;
  caption: string;
  color: string;
  photo_path: string;
  x_percent: number;
  latitude?: number | null;
  longitude?: number | null;
  y_percent: number;
  sort_order: number;
};

export type Message = {
  id: number;
  name: string;
  email: string;
  reason: string;
  message: string;
  created_at: string;
  is_read: boolean;
};

export type VisitorQuestion = {
  id: number;
  chat_id: string;
  question: string;
  answer: string;
  created_at: string;
  is_read: boolean;
};

export type Site = {
  profile: Profile;
  social_links: SocialLink[];
  news: NewsItem[];
  topics: Topic[];
  publications: Publication[];
  projects: Project[];
  recognitions: Recognition[];
  mentorships: Mentorship[];
  people: Person[];
  blocks: Block[];
  group_photos?: GroupPhoto[];
  team: TeamMember[];
  courses: Course[];
  hobbies: Hobby[];
  theme: Theme;
};

export type Theme = {
  paper?: string;
  ink?: string;
  muted?: string;
  soft?: string;
  line?: string;
  card?: string;
  link?: string;
  font_body?: string;
  font_display?: string;
  font_mono?: string;
  font_size?: number;
  tab_order?: TabId[];
  hidden_tabs?: TabId[];
  default_tab?: TabId;
  show_about?: boolean;
  show_contact?: boolean;
  show_news?: boolean;
  hobbies_layout?: "map" | "blocks" | "both";
  image_zoom?: boolean;
  image_zoom_blur?: number;
  image_zoom_dim?: number;
  custom_css?: string;
};

export type TabId = "pubs" | "recog" | "proj" | "team" | "course" | "hobby";
