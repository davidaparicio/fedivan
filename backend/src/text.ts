import { decodeHTML } from "entities";

/** Turns the HTML of a Mastodon post into plain text, keeping line breaks. */
export function htmlToText(html: string): string {
  const text = html
    .replace(/<br\s*\/?>|<\/li>/gi, "\n")
    .replace(/<\/(p|div|blockquote|pre|ul|ol|h\d)>/gi, "\n\n")
    .replace(/<[^>]+>/g, "");
  return decodeHTML(text)
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Returns `value` if it is an http(s) URL, so no other scheme reaches the page. */
export function webUrl(value: string | null | undefined): string | undefined {
  return value && /^https?:\/\//i.test(value) ? value : undefined;
}
