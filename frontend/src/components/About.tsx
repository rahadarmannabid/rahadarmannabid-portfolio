import { AboutIcon } from "./icons";

export function About({ paragraphs }: { paragraphs: string[] }) {
  return (
    <section className="about" aria-labelledby="about-h">
      <h2 id="about-h">
        <AboutIcon />
        About Me
      </h2>
      {paragraphs.map((paragraph) => (
        <p key={paragraph}>{paragraph}</p>
      ))}
    </section>
  );
}
