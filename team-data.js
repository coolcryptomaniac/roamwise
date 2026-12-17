/* ============================================================================
   TEAM & INVESTORS — EDIT THIS FILE ONLY.
   To add someone: copy a block, change the values, save. Nothing else to touch.

   photo   : put the image in /team/ and write "team/name.webp"
             (leave "" and the page shows a branded monogram instead)
   links   : linkedin / twitter / instagram / website / email are optional
   funRole : optional human title shown as a small secondary badge
   ========================================================================= */

window.RW_TEAM = [
  {
    name: "Mohit Pandey",
    role: "Solo Founder",
    funRole: "Operating behind the scenes",
    photo: "/team/mohit-pandey.webp",
    photoPosition: "50% 50%",
    bio: "Founded RoamWise and runs it alone across product, technology, partnerships and day-to-day operations, building quietly from Almora in the Himalayas.",
    links: { linkedin: "https://www.linkedin.com/in/rockermohit/", website: "/about.html#founder", email: "founder@roamwise.co.in" }
  }
];

/* Former interns. Shown in a thank-you section on /team/. They do NOT speak for
   RoamWise any more, so never add them to RW_OFFICIAL_CONTACTS and never show
   their RoamWise email addresses here. */
window.RW_ALUMNI_NOTE =
  "Febin and Deepanshi have completed their internships with RoamWise and no longer work with us. Thank you both for your time, effort and care. You helped shape RoamWise in its early months, and we wish you the very best for what comes next.";

window.RW_ALUMNI = [
  { name: "Febin", role: "Content & Growth intern", photo: "/team/febin.webp", photoPosition: "50% 28%" },
  { name: "Deepanshi", role: "B2B Partnerships intern", photo: "/team/deepanshi.webp", photoPosition: "50% 34%" }
];

/* Internship call on /team/. Set to null to hide the section. */
window.RW_INTERNSHIP_CALL = {
  title: "Internships in Kumaon",
  lede: "We are looking for interns based in the Kumaon region of Uttarakhand. Students and freshers of any gender are welcome to apply. Remote internships are open only to very high achievers who are honest and deliver their work on time, without excuses.",
  lookingFor: [
    "You live in Kumaon: Almora, Nainital, Pithoragarh, Bageshwar, Champawat or Udham Singh Nagar.",
    "You are happy to travel across the hills to meet homestay owners, guides and partners.",
    "You take on the work you are given and see it through to the end.",
    "You are frugal and down-to-earth, and you value simple living and careful spending over show."
  ],
  apply: "Write to founder@roamwise.co.in with a few lines about yourself, where you live in Kumaon and what you would like to work on.",
  email: "founder@roamwise.co.in"
};

/* Investors & advisors. Same shape. Leave the array empty [] to hide the whole
   section automatically. They also appear on The Rope Team page (/rope/),
   which reads these optional extra fields:
     kind   : "Investor" or "Advisor"
     holds  : what they help RoamWise with, in a few words
     joined : "2026-11" (year-month they signed)
     note   : why they joined, in THEIR OWN words, only with their permission
   Only add someone after they have signed. Example (copy, fill, uncomment):
   {
     name: "Full Name", kind: "Advisor", role: "Advisor, travel distribution",
     holds: "OTA and hotel-chain partnerships", photo: "/team/full-name.webp",
     photoPosition: "50% 35%", joined: "2026-11",
     bio: "Two short sentences about their work.",
     note: "",
     links: { linkedin: "https://www.linkedin.com/in/...", website: "" }
   }
*/
window.RW_INVESTORS = [];

/* Open seats on The Rope Team page. Remove a seat once it is filled. */
window.RW_ROPE_SEATS = [
  { kind: "Advisor", title: "Travel distribution", need: "Someone who has grown bookings with OTAs, hotel chains or a tourism board in India." },
  { kind: "Advisor", title: "Payments and compliance", need: "GST, payment gateways, split settlements to property owners, and staying on the right side of RBI rules." },
  { kind: "Advisor", title: "Himalayan hospitality", need: "Knows homestays and small hotels in the hills, and how to bring hundreds of them on board fairly." },
  { kind: "Advisor", title: "AI and infrastructure", need: "Has run AI products at scale and can keep a lean stack fast, cheap and reliable." },
  { kind: "Advisor", title: "Brand and creators", need: "Has built an Indian consumer brand with creators and communities rather than paid ads." },
  { kind: "Advisor", title: "Visual storytelling and short-form content", need: "A photographer and short-form producer who sets how stays, treks and creator reels look and feel on RoamWise. A quarterly role: a few reviews a year, not day-to-day work." },
  { kind: "Investor", title: "Angel investor", need: "Backs India-first consumer products early. The current round terms are public on the invest page." }
];

/* Page-level content kept here so future team updates stay in one place. */
window.RW_TEAM_INTRO =
  "RoamWise is founded and run by one person, Mohit Pandey, from Almora in Kumaon. Interns join for focused, time-bound projects.";

window.RW_TEAM_CONTACT = {
  label: "General support",
  email: "support@roamwise.co.in",
  note: "Accounts, bookings, payments and product help"
};

/* Official contacts. ONLY the people listed here speak for RoamWise.
   Keep this in step with RW_TEAM: when someone leaves, remove them here too. */
window.RW_OFFICIAL_CONTACTS = [
  { name: "Mohit Pandey", role: "Founder", email: "founder@roamwise.co.in" },
  { name: "Support", role: "Accounts, bookings, payments and product help", email: "support@roamwise.co.in" }
];

window.RW_CONTACT_NOTICE =
  "Be cautious. Only the official contacts in this box speak for RoamWise. Former interns no longer represent RoamWise. We never ask for payment, OTPs, passwords or advance deposits over WhatsApp, Telegram, Instagram or a personal email. If someone claims to represent RoamWise and is not listed in this box, treat it as unofficial and write to support@roamwise.co.in to check.";
