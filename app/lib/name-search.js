// The name search on the string and shoe pages. Every typed word has to
// appear somewhere in the product's text, in any order, so "blast rpm" finds
// "Babolat RPM Blast". Accents, case and punctuation do not matter.

const plain = (text) => String(text ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * @param {string} query what the visitor typed
 * @param {...(string | undefined)} fields the product's brand, name and so on
 */
export function matchesNameSearch(query, ...fields) {
  const words = plain(query).split(" ").filter(Boolean);
  if (!words.length) return true;
  const text = plain(fields.join(" "));
  // Without its spaces too, so "gel resolution" finds "Gel-Resolution" and "GelResolution".
  const joined = text.replaceAll(" ", "");
  return words.every((word) => text.includes(word) || joined.includes(word));
}
