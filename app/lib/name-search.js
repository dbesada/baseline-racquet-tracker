// The name search on the string and shoe pages. Every typed word has to start
// a word of the product's text, in any order, so "blast rpm" finds "Babolat
// RPM Blast" and "reso" finds "Gel-Resolution". Accents, case and punctuation
// do not matter. A typed word may run across a break in the text ("ff3" finds
// "FF 3", "mens" finds "Men's"), but it never matches from the middle of a
// word, so "mens" does not find "Women's".

const plain = (text) => String(text ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * @param {string} query what the visitor typed
 * @param {...(string | undefined)} fields the product's brand, name and so on
 */
export function matchesNameSearch(query, ...fields) {
  if (!String(query ?? "").trim()) return true;
  const words = plain(query).split(" ").filter(Boolean);
  // Typed, but nothing searchable in it (other scripts, punctuation only): no match.
  if (!words.length) return false;
  const tokens = plain(fields.join(" ")).split(" ").filter(Boolean);
  // The text without its spaces, and where each of its words starts in it.
  const joined = tokens.join("");
  const starts = [];
  let offset = 0;
  for (const token of tokens) { starts.push(offset); offset += token.length; }
  const startsAWord = (word) => starts.some((start) => joined.startsWith(word, start));
  // The typed words together may also be one word in the text ("gel resolution" finds "GelResolution").
  return words.every(startsAWord) || (words.length > 1 && startsAWord(words.join("")));
}
