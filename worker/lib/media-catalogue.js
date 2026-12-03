/* Media shop: books sold directly through RoamWise checkout (3 Dec 2026, founder decision).
 * The buyer pays RoamWise (Cashfree / UPI / wallet); the order is routed by the founder to the print-on-demand
 * publisher (Pothi) to print and ship to the buyer: fulfilment 'manual' (lib/shop-fulfil.js emails the founder
 * the route link and the address; Qikink never sees these lines). Prices = the publisher's own list price
 * (checked on store.pothi.com, 3 Dec 2026). No maxDiscount: the print cost is not on file, so codes and Coins never
 * reduce a book (shop-discount.js treats a missing maxDiscount as 0). Covers: /shop/img/book-<id>.webp. */
const SHELF = 'Books';
const book = (id, name, description, rupees, route, label = 'Paperback', cover = id) => Object.freeze({
  id: 'book-' + id, name, type: 'Book · ' + label, description, image: 'https://roamwise.co.in/shop/img/book-' + cover + '.webp',
  pricePaise: rupees * 100, maxQty: 10, fulfilment: 'manual', route, shelf: SHELF,
  variants: Object.freeze([Object.freeze({ id: 'paperback', label })]),
});

export const MEDIA_PRODUCTS = Object.freeze([
  book('yuga-the-silicon-age', 'Yuga: The Silicon Age · Mohit Pandey', 'A science-fiction novel of code, myth and memory: a cryptographer, a lost civilisation and an ancient AI beneath Kasar Devi, Almora. 286 pages.', 999, 'https://store.pothi.com/book/mohit-pandey-yuga-silicon-age/', 'Paperback · standard'),
  book('yuga-the-silicon-age-compact', 'Yuga: The Silicon Age (compact edition) · Mohit Pandey', 'The same novel in a compact, lower-priced edition.', 349, 'https://store.pothi.com/book/mohit-pandey-yuga-silicon-age-0/', 'Paperback · compact', 'yuga-the-silicon-age'),
  book('ai-ki-pathshala', 'AI Ki Pathshala · Mohit Pandey', 'A 311-page, plain-language introduction to AI, machine learning and prompting, for students and first-time learners.', 599, 'https://store.pothi.com/book/mohit-pandey-ai-ki-pathshala/'),
  book('gyanverse', 'GYANVERSE · Class 9 to 12 Exam Companion', 'A 186-page companion for Class 9 to 12 exams, made for quick, clear revision.', 349, 'https://store.pothi.com/book/mohit-pandey-gyanverse-class-9-12-flagship-exam-companion-0/'),
  book('volts-and-vengeance', 'Volts & Vengeance · An EV Encyclopedia', 'A 519-page EV reference: history, engineering and the changing economics of electric vehicles.', 1999, 'https://store.pothi.com/book/mohit-pandey-volts-vengeance-ev-encyclopedia/'),
]);
