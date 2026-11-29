export function pageHead(title: string, description: string) {
  return {
    meta: [
      { title: `${title} · СПТ Ассистент` },
      { name: "description", content: description },
      { property: "og:title", content: `${title} · СПТ Ассистент` },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { property: "og:image", content: "/og-image.png" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: "/og-image.png" },
    ],
  };
}
