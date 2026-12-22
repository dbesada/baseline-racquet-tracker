// The name search on the string and shoe pages. Every typed word has to be
// found in the product's text, in any order, so "blast rpm" finds "Babolat RPM
// Blast". Accents, case and punctuation do not matter.
//
// A typed word is found where it starts a word of the text, also across a
// break in it ("reso" finds "Gel-Resolution", "ff3" finds "FF 3", "mens" finds
// "Men's"). A word of letters is also found inside a longer word, because
// stores write some names as one word ("tour" finds "Polytour", "court" finds
// "NikeCourt"). Two kinds of word must start a word:
//   - anything with a digit in it, so gauge "17" does not find "117";
//   - "men", "mens", "man" and "male", which sit inside "women", "womens",
//     "woman" and "female".

const plain = (text) => String(text ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const startOnly = new Set(["men", "mens", "man", "male"]);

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
  const insideAWord = (word) => word.length >= 3 && !/\d/.test(word) && !startOnly.has(word) && tokens.some((token) => token.includes(word));
  return words.every((word) => startsAWord(word) || insideAWord(word));
}
