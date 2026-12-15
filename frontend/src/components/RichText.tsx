export function RichText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((part, index) =>
        part.startsWith("**") && part.endsWith("**") ? <strong key={index}>{part.slice(2, -2)}</strong> : <span key={index}>{part}</span>,
      )}
    </>
  );
}

export function OptionalLink({
  href,
  className,
  children,
}: {
  href: string;
  className: string;
  children: React.ReactNode;
}) {
  if (!href) {
    return (
      <span className={className} aria-disabled="true">
        {children}
      </span>
    );
  }
  const external = /^https?:/i.test(href);
  return (
    <a className={className} href={href} {...(external ? { target: "_blank", rel: "noreferrer" } : { download: href.startsWith("/media/") ? true : undefined })}>
      {children}
    </a>
  );
}
