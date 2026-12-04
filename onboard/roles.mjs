/* ============================================================================
   onboard/roles.mjs — every self-onboarding role RoamWise accepts, as data.
   ============================================================================
   ONE source of truth, imported by the browser form (onboard/app.js) AND the
   Worker (worker/handlers/onboard.js). The Worker re-validates everything with
   these same rules, so the browser can never award itself a plan, a price, a
   badge or a payout.

   Adding a role = one entry here. Nothing else needs to change.

   Field types: text · email · tel · url · number · select · multi · textarea · check
   Field keys shared by every role live in COMMON (identity, tax, payout, consents).
   Properties keep their own, older, fully automated flow at /partner/join/
   (self-listing + MOU + payouts); the hub links there instead of duplicating it.

   Founder decisions encoded here (do not change without him):
   - creators/artists: earnings capped at Rs 10,000 a month (Nov 2026)
   - creators: outreach never promises paid fees, commissions or jobs
   - artists: founding plan free; paid tiers only after artist 100 (19 Oct 2026)
   - providers: listing is free; Verified badge only after documents are checked
   - property commission 7% free plan / 5% paid plans (handled by /partner/join/)
   ========================================================================= */

import { COUNTRY_OPTIONS } from '../compliance/countries.mjs';

export const ONBOARD_VERSION = '2026-11-29-V3';   // V3: blocked-country list + local-law self-certification (GitLab model), AI review
export const EARNINGS_CAP_INR = 10000;          // per person per calendar month (creators, artists)
export const REFUND_WINDOW_DAYS = 7;            // matches refund-policy.html §7
export const ORDER_TTL_HOURS = 24;              // an unpaid checkout expires after this

export const LANGS = ['English', 'हिन्दी (Hindi)', 'Kumaoni', 'Garhwali', 'Other'];
export const ENTITY_TYPES = ['Individual', 'Sole proprietor', 'Partnership / LLP', 'Private / public company', 'Trust / NGO / society', 'Self-help group / co-operative', 'Government body'];
export const STATES = ['Uttarakhand', 'Himachal Pradesh', 'Delhi', 'Uttar Pradesh', 'Haryana', 'Punjab', 'Rajasthan', 'Jammu & Kashmir', 'Ladakh', 'Maharashtra', 'Goa', 'Karnataka', 'Kerala', 'Tamil Nadu', 'Telangana', 'Andhra Pradesh', 'Gujarat', 'Madhya Pradesh', 'West Bengal', 'Sikkim', 'Assam', 'Meghalaya', 'Odisha', 'Bihar', 'Jharkhand', 'Chhattisgarh', 'Other Indian state / UT', 'Outside India'];
export const HEARD = ['RoamWise email', 'WhatsApp message', 'Instagram', 'A friend or partner', 'Incubator / college', 'Google search', 'RoamWise app', 'Event', 'Other'];

/* Shown on every role. `earn` fields only when the role can receive money from RoamWise. */
export const COMMON = {
  identity: [
    { k: 'fullName', label: 'Your full name (as on your ID)', type: 'text', req: true, max: 80 },
    { k: 'email', label: 'Email', type: 'email', req: true, max: 120, help: 'Your signed MOU, receipts and every update come here.' },
    { k: 'whatsapp', label: 'WhatsApp number', type: 'tel', req: true, max: 16, help: 'Indian mobile (10 digits) or +country code.' },
    { k: 'country', label: 'Country you live / work in', type: 'select', req: true, opts: COUNTRY_OPTIONS },
    { k: 'town', label: 'Town / city you are based in', type: 'text', req: true, max: 60 },
    { k: 'state', label: 'State (India) — choose "Outside India" otherwise', type: 'select', req: true, opts: STATES },
    { k: 'pin', label: 'PIN code', type: 'text', req: false, max: 6, help: 'Leave blank if outside India.' },
    { k: 'lang', label: 'Language you prefer', type: 'select', req: true, opts: LANGS },
    { k: 'heard', label: 'How did you hear about RoamWise?', type: 'select', req: false, opts: HEARD },
  ],
  business: [
    { k: 'entity', label: 'You are joining as', type: 'select', req: true, opts: ENTITY_TYPES },
    { k: 'businessName', label: 'Business / brand name (if any)', type: 'text', req: false, max: 100 },
    { k: 'signerRole', label: 'Your role (owner, manager, director…)', type: 'text', req: false, max: 60, help: 'Needed if you sign for a business. You confirm you are authorised.' },
    { k: 'gstin', label: 'GSTIN (only if registered)', type: 'text', req: false, max: 15 },
  ],
  payout: [
    { k: 'payoutUpi', label: 'UPI ID for payouts', type: 'text', req: false, max: 60, help: 'Fastest. Example: name@okaxis' },
    { k: 'payoutName', label: 'Account holder name', type: 'text', req: false, max: 100 },
    { k: 'payoutAccount', label: 'Bank account number (if no UPI)', type: 'text', req: false, max: 18 },
    { k: 'payoutIfsc', label: 'IFSC (if bank account)', type: 'text', req: false, max: 11 },
    { k: 'pan', label: 'PAN (India) — needed once tax must be deducted', type: 'text', req: false, max: 10, help: 'Without PAN the law sets a higher TDS rate. Stored privately, never shown.' },
  ],
};

/* Plans: inr 0 = free. days 0 = one-time / lifetime of the agreement. `on` = offered by default;
   the founder can switch plans on/off or add a plan for a role in Firestore config/onboarding
   (validated by core.mjs: 1 to 50,000 rupees, 1 to 1,095 days). */
const FREE = (label, benefits) => ({ id: 'free', label, inr: 0, days: 0, on: true, benefits });

export const ROLES = {
  creator: {
    label: 'Travel & food creator', icon: '🎥', group: 'Creators',
    blurb: 'Vloggers, reel makers, photographers and food bloggers who want stay, food and travel collaborations.',
    earns: true, capped: true, publicListing: true, regulated: false,
    fields: [
      { k: 'primaryHandle', label: 'Main profile link (Instagram / YouTube)', type: 'url', req: true, max: 200 },
      { k: 'otherLinks', label: 'Other profile links (one per line)', type: 'textarea', req: false, max: 600 },
      { k: 'followers', label: 'Followers on your main profile', type: 'select', req: true, opts: ['Under 1K', '1K–10K', '10K–50K', '50K–1L', '1L–5L', '5L+'] },
      { k: 'niches', label: 'What you make', type: 'multi', req: true, opts: ['Travel', 'Food', 'Adventure / trek', 'Spiritual / pilgrimage', 'Luxury', 'Budget / backpacking', 'Culture & heritage', 'Wellness', 'Workation', 'Family', 'Photography', 'Drone'] },
      { k: 'deliverables', label: 'What you can deliver', type: 'multi', req: true, opts: ['Reels', 'Stories', 'YouTube video', 'Photos for the property', 'Blog / review', 'Live session', 'UGC (no posting)'] },
      { k: 'dealModes', label: 'Collaborations you accept', type: 'multi', req: true, opts: ['Barter (stay / meal in exchange)', 'Barter + travel cost', 'Paid only', 'Affiliate / referral earnings'] },
      { k: 'travelRadiusKm', label: 'How far you will travel for a collaboration (km)', type: 'number', req: false, min: 0, max: 5000 },
      { k: 'availability', label: 'Months you are usually available', type: 'text', req: false, max: 120 },
      { k: 'sample', label: 'Link to your best recent post', type: 'url', req: false, max: 200 },
    ],
    docs: [{ k: 'profileProof', label: 'Screenshot of your profile insights (last 30 days)', req: false }],
    plans: [FREE('Creator Network — free', ['Listed in the creator network (phone hidden)', 'Matched to properties within your radius', 'Briefs approved by you before any work'])],
  },
  artist: {
    label: 'Artist / painter / craftsperson', icon: '🎨', group: 'Creators',
    blurb: 'Painters, Aipan and folk artists, photographers, sculptors and craftspeople who want a gallery page and buyers.',
    earns: true, capped: true, publicListing: true, regulated: false,
    fields: [
      { k: 'artForms', label: 'Your art forms', type: 'multi', req: true, opts: ['Painting', 'Aipan', 'Folk / tribal art', 'Sketch / illustration', 'Photography', 'Sculpture', 'Textile / weaving', 'Woodcraft', 'Pottery', 'Jewellery', 'Calligraphy', 'Digital art', 'Music', 'Other'] },
      { k: 'portfolio', label: 'Portfolio / Instagram link', type: 'url', req: true, max: 200 },
      { k: 'priceBand', label: 'Typical price of one work', type: 'select', req: true, opts: ['Under ₹1,000', '₹1,000–5,000', '₹5,000–20,000', '₹20,000–1 lakh', 'Above ₹1 lakh'] },
      { k: 'commissions', label: 'Do you take custom commissions?', type: 'select', req: true, opts: ['Yes', 'No', 'Sometimes'] },
      { k: 'workshops', label: 'Can you run workshops for travellers?', type: 'select', req: false, opts: ['Yes, at my studio', 'Yes, at a property', 'Online only', 'No'] },
      { k: 'shipping', label: 'Can you ship your work?', type: 'select', req: true, opts: ['Yes, across India', 'Yes, worldwide', 'Local pickup only'] },
      { k: 'bio', label: 'About you and your work (2–4 lines)', type: 'textarea', req: true, max: 600 },
    ],
    docs: [{ k: 'workPhotos', label: 'Photos of 3 works you own the rights to', req: false }],
    plans: [
      FREE('Founding artist — free', ['Own gallery page', 'Up to 24 works', 'Buyer enquiries to your own WhatsApp']),
      { id: 'autopilot', label: 'Autopilot', inr: 199, days: 0, on: false, benefits: ['24 works', 'Kala presents your work', 'Wall preview, finder and comparison', 'Enquiry log'] },
      { id: 'spotlight', label: 'Spotlight (30 days)', inr: 499, days: 30, on: false, benefits: ['Homepage Painting of the week', 'Everything in Autopilot'] },
      { id: 'premium', label: 'Premium (90 days)', inr: 1999, days: 90, on: false, benefits: ['A person sets up your page, bio and photos', 'Buyer research list', 'Priority WhatsApp'] },
    ],
  },
  guide: {
    label: 'Local guide / trek leader', icon: '🥾', group: 'Local providers',
    blurb: 'Certified or experienced local guides, trek leaders, naturalists, heritage and temple guides.',
    earns: true, capped: false, publicListing: true, regulated: true,
    fields: [
      { k: 'guideTypes', label: 'What you guide', type: 'multi', req: true, opts: ['Treks', 'Heritage / city walks', 'Temples / pilgrimage', 'Wildlife / birding', 'Village & culture', 'Photography tours', 'Camping', 'River / water activities'] },
      { k: 'areas', label: 'Areas / routes you cover', type: 'textarea', req: true, max: 400 },
      { k: 'experienceYears', label: 'Years of experience', type: 'number', req: true, min: 0, max: 60 },
      { k: 'groupMax', label: 'Largest group you take', type: 'number', req: true, min: 1, max: 200 },
      { k: 'dayRate', label: 'Your usual price per day (₹)', type: 'number', req: true, min: 0, max: 100000 },
      { k: 'languages', label: 'Languages you guide in', type: 'text', req: true, max: 120 },
      { k: 'firstAid', label: 'First-aid / WFR training', type: 'select', req: true, opts: ['Valid certificate', 'Expired certificate', 'No formal training'] },
      { k: 'licence', label: 'Guide licence / registration number (if any)', type: 'text', req: false, max: 40 },
    ],
    docs: [{ k: 'idProof', label: 'Government photo ID', req: true }, { k: 'guideLicence', label: 'Guide licence / tourism registration', req: false }, { k: 'firstAidCert', label: 'First-aid certificate', req: false }],
    plans: [FREE('Verified listing — free', ['Listed on the map and in Ailon Tusk', 'Bookings routed to you with a code', 'Verified badge after document check + one good trip'])],
  },
  transport: {
    label: 'Taxi / driver / vehicle rental', icon: '🚕', group: 'Local providers',
    blurb: 'Taxi owners, drivers, tempo travellers, bike and scooty rentals.',
    earns: true, capped: false, publicListing: true, regulated: true,
    fields: [
      { k: 'vehicleTypes', label: 'Vehicles you offer', type: 'multi', req: true, opts: ['Hatchback', 'Sedan', 'SUV (6–7 seats)', 'Tempo traveller', 'Mini bus / bus', 'Bike', 'Scooty', 'EV'] },
      { k: 'fleetSize', label: 'Number of vehicles', type: 'number', req: true, min: 1, max: 500 },
      { k: 'vehicleReg', label: 'Registration number of your main vehicle', type: 'text', req: true, max: 13 },
      { k: 'commercialPermit', label: 'Commercial (yellow-plate) permit?', type: 'select', req: true, opts: ['Yes, commercial permit', 'No, private vehicle', 'Rental (bike/scooty) licence'] },
      { k: 'routes', label: 'Routes / areas you serve', type: 'textarea', req: true, max: 400 },
      { k: 'perKm', label: 'Usual rate per km (₹)', type: 'number', req: true, min: 0, max: 500 },
      { k: 'hillExperience', label: 'Mountain driving experience (years)', type: 'number', req: true, min: 0, max: 60 },
      { k: 'driverIsOwner', label: 'Who drives?', type: 'select', req: true, opts: ['I drive myself', 'My hired drivers', 'Both'] },
      /* Pricing the way hill taxis actually quote (29 Nov 2026): per km with a daily minimum, or per day, plus the extras. */
      { k: 'pricingModel', label: 'How you price', type: 'select', req: true, opts: ['Per km (with daily minimum km)', 'Per day (fixed km included)', 'Both', 'Fixed fare per route'] },
      { k: 'minKmPerDay', label: 'Minimum km charged per day', type: 'number', req: false, min: 0, max: 1000, help: 'Common in the hills: 250 km a day.' },
      { k: 'perDay', label: 'Rate per day (₹)', type: 'number', req: false, min: 0, max: 100000 },
      { k: 'kmIncludedPerDay', label: 'Km included in the day rate', type: 'number', req: false, min: 0, max: 1000 },
      { k: 'driverAllowance', label: 'Driver allowance (bata) per day (₹)', type: 'number', req: true, min: 0, max: 5000, help: '0 if included in your rate.' },
      { k: 'driverNightStay', label: 'Driver night stay', type: 'select', req: true, opts: ['Included in my rate', 'Guest arranges a room', 'Extra charge (in allowance)', 'Driver stays in vehicle'] },
      { k: 'driverFood', label: 'Driver food', type: 'select', req: true, opts: ['Included in allowance', 'Guest provides', 'Driver manages'] },
      { k: 'fuel', label: 'Fuel', type: 'select', req: true, opts: ['Included in the rate', 'Extra, at actual cost', 'Self-drive: guest refuels'] },
      { k: 'tollsParking', label: 'Tolls, parking and state tax', type: 'select', req: true, opts: ['Extra, at actual cost', 'Included in the rate'] },
      { k: 'nightCharge', label: 'Night driving charge after 10 pm (₹, 0 if none)', type: 'number', req: false, min: 0, max: 5000 },
      { k: 'waitingPerHour', label: 'Waiting charge per hour (₹)', type: 'number', req: false, min: 0, max: 5000 },
      { k: 'routeFares', label: 'Fixed fares for popular routes (one per line)', type: 'textarea', req: false, max: 800, help: 'e.g. Kathgodam → Almora sedan ₹2,800 one way' },
    ],
    docs: [{ k: 'dl', label: 'Driving licence', req: true }, { k: 'rc', label: 'Vehicle RC', req: true }, { k: 'insurance', label: 'Valid commercial insurance', req: true }, { k: 'driverPhoto', label: 'Clear photo of the driver (face)', req: true }, { k: 'permit', label: 'Commercial permit / fitness', req: false }, { k: 'puc', label: 'Pollution (PUC) certificate', req: false }],
    plans: [FREE('Verified listing — free', ['Listed for RoamWise trips and Tusk', 'Bookings routed to you with a code', 'Verified badge after documents are checked'])],
  },
  food: {
    label: 'Restaurant / café / home kitchen', icon: '🍲', group: 'Local providers',
    blurb: 'Restaurants, cafés, dhabas, home kitchens and local food sellers.',
    earns: true, capped: false, publicListing: true, regulated: true,
    fields: [
      { k: 'foodType', label: 'Type', type: 'select', req: true, opts: ['Restaurant', 'Café', 'Dhaba', 'Home kitchen', 'Bakery', 'Food stall', 'Packaged local food'] },
      { k: 'cuisines', label: 'Cuisines / signature dishes', type: 'text', req: true, max: 160 },
      { k: 'veg', label: 'Food served', type: 'select', req: true, opts: ['Pure veg', 'Veg + egg', 'Veg & non-veg', 'Jain options'] },
      { k: 'seats', label: 'Seats (0 if delivery only)', type: 'number', req: true, min: 0, max: 2000 },
      { k: 'avgSpend', label: 'Average spend per person (₹)', type: 'number', req: true, min: 0, max: 20000 },
      { k: 'mapsLink', label: 'Google Maps link', type: 'url', req: false, max: 300 },
      { k: 'fssai', label: 'FSSAI licence / registration number', type: 'text', req: false, max: 14, help: '14 digits. Required before the Verified badge.' },
      { k: 'groupMeals', label: 'Can you serve groups of 15+?', type: 'select', req: true, opts: ['Yes', 'With 1 day notice', 'No'] },
    ],
    docs: [{ k: 'fssaiCert', label: 'FSSAI certificate', req: true }, { k: 'menu', label: 'Menu with prices', req: false }],
    plans: [FREE('Verified listing — free', ['On Discover, the map and in Tusk', 'Creator food collaborations', 'Group-meal enquiries'])],
  },
  operator: {
    label: 'Tour / trek / activity operator', icon: '🧭', group: 'Local providers',
    blurb: 'Travel agencies, trek and adventure companies, camping, rafting, paragliding and activity operators.',
    earns: true, capped: false, publicListing: true, regulated: true,
    fields: [
      { k: 'activities', label: 'What you run', type: 'multi', req: true, opts: ['Treks', 'Camping', 'Rafting', 'Paragliding', 'Skiing', 'Cycling / MTB', 'Tour packages', 'Pilgrimage packages', 'Corporate offsites', 'School trips'] },
      { k: 'operatingSince', label: 'Operating since (year)', type: 'number', req: true, min: 1950, max: 2026 },
      { k: 'tripsPerYear', label: 'Trips / batches per year', type: 'number', req: true, min: 0, max: 100000 },
      { k: 'website', label: 'Website or Instagram', type: 'url', req: false, max: 200 },
      { k: 'adventureReg', label: 'Adventure / tourism registration number (if any)', type: 'text', req: false, max: 40 },
      { k: 'insuranceCover', label: 'Do your trips include accident insurance?', type: 'select', req: true, opts: ['Yes, always', 'On request', 'No'] },
      { k: 'cancellation', label: 'Your cancellation policy (short)', type: 'textarea', req: true, max: 400 },
    ],
    docs: [{ k: 'reg', label: 'Business / tourism registration', req: true }, { k: 'adventureLicence', label: 'Adventure activity licence (where the state requires one)', req: false }, { k: 'insuranceDoc', label: 'Insurance policy', req: false }],
    plans: [FREE('Verified listing — free', ['Packages listed by name and inclusions', 'Group enquiries routed to you', 'Verified badge after documents + one good trip'])],
  },
  wellness: {
    label: 'Yoga / wellness teacher', icon: '🧘', group: 'Local providers',
    blurb: 'Yoga, meditation, ayurveda and sound-healing teachers and retreat hosts.',
    earns: true, capped: false, publicListing: true, regulated: false,
    fields: [
      { k: 'practices', label: 'What you teach', type: 'multi', req: true, opts: ['Hatha yoga', 'Vinyasa', 'Ashtanga', 'Meditation', 'Pranayama', 'Ayurveda', 'Sound healing', 'Retreat hosting', 'Corporate wellness'] },
      { k: 'certification', label: 'Certification (e.g. RYT-200, YCB, none)', type: 'text', req: true, max: 80 },
      { k: 'sessionRate', label: 'Price per session (₹)', type: 'number', req: true, min: 0, max: 100000 },
      { k: 'mode', label: 'Where you teach', type: 'multi', req: true, opts: ['At my centre', 'At a property', 'Outdoors', 'Online'] },
      { k: 'bio', label: 'About your practice (2–4 lines)', type: 'textarea', req: true, max: 600 },
    ],
    docs: [{ k: 'certDoc', label: 'Teaching certificate', req: false }],
    plans: [FREE('Wellness partner — free', ['Listed for retreats and stays', 'Matched with properties hosting retreats'])],
  },
  organiser: {
    label: 'Group-trip organiser / travel company', icon: '👥', group: 'Business',
    blurb: 'Companies and community leaders who run group trips and want RoamWise group tools.',
    earns: false, capped: false, publicListing: false, regulated: false,
    fields: [
      { k: 'groupsPerYear', label: 'Group trips per year', type: 'number', req: true, min: 0, max: 100000 },
      { k: 'avgGroupSize', label: 'Average group size', type: 'number', req: true, min: 1, max: 1000 },
      { k: 'website', label: 'Website or Instagram', type: 'url', req: false, max: 200 },
      { k: 'needs', label: 'What you need from RoamWise', type: 'multi', req: true, opts: ['Group chat & polls', 'Collect money from members', 'Stays at net rates', 'Itinerary builder', 'Creators for promotion', 'Branded trip pages'] },
      { k: 'model', label: 'Pricing model you prefer', type: 'select', req: true, opts: ['Free + commission', 'Per trip', 'Monthly subscription', 'Not sure yet'] },
    ],
    docs: [{ k: 'reg', label: 'Business registration (if a company)', req: false }],
    plans: [FREE('Organiser — free + commission', ['Group tools for your trips', 'Commission only on bookings made through RoamWise'])],
  },
  brand: {
    label: 'Brand / sponsor', icon: '🏷️', group: 'Business',
    blurb: 'Brands that want to sponsor trips, events, creators or the RoamWise community.',
    earns: false, capped: false, publicListing: false, regulated: false,
    fields: [
      { k: 'category', label: 'Brand category', type: 'text', req: true, max: 80 },
      { k: 'website', label: 'Website', type: 'url', req: true, max: 200 },
      { k: 'interest', label: 'Interested in', type: 'multi', req: true, opts: ['Creator campaigns', 'Event sponsorship', 'In-app placement', 'Merch co-branding', 'Group-trip sponsorship', 'CSR / sustainability'] },
      { k: 'budgetBand', label: 'Typical budget', type: 'select', req: false, opts: ['Under ₹25,000', '₹25,000–1 lakh', '₹1–5 lakh', 'Above ₹5 lakh', 'Barter / product only'] },
    ],
    docs: [],
    plans: [FREE('Brand partner — free to join', ['Proposals prepared for your goals', 'Nothing is charged until you approve a written quote'])],
  },
  campus: {
    label: 'Campus ambassador / college club', icon: '🎓', group: 'Community',
    blurb: 'Students and college clubs (E-Cells, travel clubs) who want to run RoamWise trips and events.',
    earns: true, capped: true, publicListing: false, regulated: false,
    fields: [
      { k: 'college', label: 'College / university', type: 'text', req: true, max: 120 },
      { k: 'course', label: 'Course and year', type: 'text', req: true, max: 80 },
      { k: 'club', label: 'Club / society (if any)', type: 'text', req: false, max: 80 },
      { k: 'reach', label: 'Students you can reach', type: 'select', req: true, opts: ['Under 100', '100–500', '500–2,000', '2,000+'] },
      { k: 'ideas', label: 'Trip or event ideas', type: 'textarea', req: false, max: 400 },
    ],
    docs: [{ k: 'collegeId', label: 'College ID card', req: true }],
    plans: [FREE('Campus ambassador — free', ['Referral rewards within the monthly cap', 'Certificate for verified activity'])],
  },
  artisan: {
    label: 'Craft & local goods seller', icon: '🧶', group: 'Local providers',
    blurb: 'Weavers, woolcraft, handicraft, food-product and other local goods makers and sellers (Munsiyari wool, Aipan, ringal, honey, pickles and more).',
    earns: true, capped: false, publicListing: true, regulated: false,
    fields: [
      { k: 'goodsType', label: 'What you make or sell', type: 'multi', req: true, opts: ['Woollen / handloom', 'Handicraft / wood / ringal', 'Jewellery', 'Home decor', 'Packaged food / spices / honey', 'Herbal / wellness products', 'Paintings & folk art', 'Clothing', 'Other local goods'] },
      { k: 'craftStory', label: 'Your craft in 2–4 lines (traditional technique, who makes it)', type: 'textarea', req: true, max: 600 },
      { k: 'madeBy', label: 'Who makes the goods', type: 'select', req: true, opts: ['I make them myself', 'My family or workshop', 'A self-help group / co-operative', 'I source from local makers'] },
      { k: 'priceFrom', label: 'Price of your lowest-priced item (₹)', type: 'number', req: true, min: 0, max: 1000000 },
      { k: 'priceTo', label: 'Price of your highest-priced item (₹)', type: 'number', req: false, min: 0, max: 1000000 },
      { k: 'shipping', label: 'How buyers get the goods', type: 'multi', req: true, opts: ['Pick up in person', 'I ship in India', 'I ship abroad', 'Buy at my shop or stall'] },
      { k: 'madeToOrder', label: 'Made to order?', type: 'select', req: true, opts: ['Ready stock', 'Made to order', 'Both'] },
      { k: 'shopLink', label: 'Shop, Instagram or website link', type: 'url', req: false, max: 200 },
      { k: 'giTag', label: 'GI tag / craft-mark / Udyam number (if any)', type: 'text', req: false, max: 40 },
    ],
    docs: [{ k: 'idProof', label: 'Government photo ID', req: false }, { k: 'productPhoto', label: 'Photo of you with your work', req: false }],
    plans: [FREE('Craft partner: free', ['Listed in Discover for local goods', 'Matched with creators and stays that want authentic gifts', 'Buyers contact you directly'])],
  },
  service: {
    label: 'Photographer, rental or other local service', icon: '📷', group: 'Local providers',
    blurb: 'Photographers, videographers, bike or gear rental, tutors, tailors, drivers-for-hire and other local service providers.',
    earns: true, capped: false, publicListing: true, regulated: false,
    fields: [
      { k: 'serviceType', label: 'What you offer', type: 'select', req: true, opts: ['Photographer / videographer', 'Bike / scooter rental', 'Trekking or camping gear rental', 'Tailor / repair', 'Tutor / language teacher', 'Spa / massage', 'Event helper / decorator', 'Other service'] },
      { k: 'serviceDetail', label: 'Describe your service (2–4 lines)', type: 'textarea', req: true, max: 600 },
      { k: 'serviceAreas', label: 'Places you serve', type: 'text', req: true, max: 160 },
      { k: 'experienceYears', label: 'Years of experience', type: 'number', req: true, min: 0, max: 60 },
      { k: 'startingRate', label: 'Starting price (₹)', type: 'number', req: true, min: 0, max: 1000000 },
      { k: 'rateUnit', label: 'Price is per', type: 'select', req: true, opts: ['Hour', 'Half day', 'Day', 'Session / job', 'Item'] },
      { k: 'portfolioLink', label: 'Portfolio, Instagram or website link', type: 'url', req: false, max: 200 },
      { k: 'insured', label: 'Do you carry insurance for guests or gear?', type: 'select', req: true, opts: ['Yes', 'No', 'Not needed for my service'] },
    ],
    docs: [{ k: 'idProof', label: 'Government photo ID', req: false }, { k: 'workSample', label: 'Sample of your work or rate card', req: false }],
    plans: [FREE('Service partner: free', ['Listed in Discover for local services', 'Matched with travellers, creators and stays', 'Enquiries go to you directly'])],
  },
  property: {
    label: 'Homestay / hotel / venue', icon: '🏡', group: 'Stays',
    blurb: 'Homestays, hotels, resorts, hostels, villas, retreat centres and wedding venues.',
    external: '/partner/join/', earns: true, capped: false, publicListing: true, regulated: true, fields: [], docs: [], plans: [],
  },
};

/* Photos and videos uploaded in the form (worker/handlers/partner-media.js, onboard target). min = needed to join. */
export const MEDIA = {
  creator: { label: 'Your work: best photos, thumbnails and reels', photos: { min: 0, max: 20 }, videos: { max: 3 }, minAny: 0, help: 'Optional but it gets you matched faster: your best photos and reels.' },
  artist: { label: 'Photos of your artworks (and a studio video if you like)', photos: { min: 3, max: 40 }, videos: { max: 3 }, minAny: 3, help: 'At least 3 works you own the rights to. Shoot in daylight, straight on, no filters.' },
  transport: { label: 'Vehicle photos (outside, inside, number plate visible)', photos: { min: 2, max: 20 }, videos: { max: 1 }, minAny: 2, help: 'At least 2 clear photos of the vehicle guests will ride in.' },
  guide: { label: 'Photos from your treks or walks', photos: { min: 0, max: 20 }, videos: { max: 2 }, minAny: 0 },
  food: { label: 'Photos of your place and signature dishes', photos: { min: 0, max: 20 }, videos: { max: 2 }, minAny: 0 },
  operator: { label: 'Trip photos and videos', photos: { min: 0, max: 30 }, videos: { max: 3 }, minAny: 0 },
  wellness: { label: 'Photos of your sessions or space', photos: { min: 0, max: 20 }, videos: { max: 2 }, minAny: 0 },
  artisan: { label: 'Photos of your goods and of you making them', photos: { min: 3, max: 30 }, videos: { max: 2 }, minAny: 3, help: 'At least 3 clear daylight photos of goods you make or sell.' },
  service: { label: 'Photos of your work or equipment', photos: { min: 0, max: 20 }, videos: { max: 2 }, minAny: 0 },
  organiser: { label: 'Photos from your group trips', photos: { min: 0, max: 20 }, videos: { max: 2 }, minAny: 0 },
};
/* Everyone gets a free-text box for what the form does not ask. */
Object.keys(ROLES).forEach((id) => { const R = ROLES[id]; if (!R.external && !R.fields.some((f) => f.k === 'notes')) R.fields.push({ k: 'notes', label: 'Anything unique about you or your work (optional)', type: 'textarea', req: false, max: 1500, help: 'Anything the form did not ask: languages, specialities, conditions, achievements.' }); });

export const ROLE_IDS = Object.keys(ROLES);
export const mouVersion = (role) => 'RW-OMOU-' + role.toUpperCase() + '-' + ONBOARD_VERSION;
