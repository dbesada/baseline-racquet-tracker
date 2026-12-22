// A section heading's count: "6 of 212 products" while only part of the
// section is listed, "6 products" once all of it is.
export function sectionCount(shown, total) {
  return `${shown < total ? `${shown} of ${total}` : total} ${total === 1 ? "product" : "products"}`;
}
