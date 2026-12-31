/* ============================================================================
   worker/data/tusk-facts.js — Ailon Tusk's VERIFIED facts pack
   ============================================================================
   Every line here was checked against an official or primary source on
   `checkedAt`. Tusk is told to treat these as the only authoritative facts and
   to say "not sure, check <official site>" for anything else.

   Rules for editing (humans and the weekly refresh task alike):
   - One fact per string, short, no marketing. Prefer "about" for dates the
     authority changes each year, and always name the official site.
   - Never add supplier net rates, private phone numbers or WhatsApp numbers.
   - Bump `checkedAt` only after re-checking the source. Set `validUntil` on
     anything seasonal: after that date the item is NOT served (stale facts are
     worse than none) until someone re-checks it.
   - Phone numbers and links Tusk may say are only the ones that appear here
     (see lib/tusk-facts.js guardAnswer).
   ========================================================================= */
export const TUSK_FACTS = {
  v: 1,
  reviewedAt: '2026-12-27',
  items: [
    {
      id: 'emergency-india',
      title: 'Emergency and tourist helplines (India)',
      keys: ['emergency', 'helpline', 'sos', 'police', 'ambulance', 'help number', 'lost my', 'stolen', 'accident', 'tourist help'],
      facts: [
        'All emergencies (police, fire, ambulance): dial 112.',
        'Ambulance: 108 works in most states, including Uttarakhand, Himachal Pradesh and Gujarat.',
        'Ministry of Tourism 24x7 tourist helpline: 1363 or 1800-11-1363 (toll free), in Hindi, English and 10 foreign languages. It also helps in distress and alerts authorities.',
        'For a RoamWise booking problem, open your trip or wallet page on roamwise.co.in; refunds go back to the original payment method.'
      ],
      sources: ['https://www.indembassysweden.gov.in/page/tourist-help-line-in-india/', 'https://112.gov.in'],
      checkedAt: '2026-12-14',
      validUntil: '2027-12-14',
      direct: true
    },
    {
      id: 'gir',
      title: 'Gir National Park (Sasan Gir, Gujarat)',
      keys: ['gir', 'sasan', 'devalia', 'lion safari', 'asiatic lion'],
      facts: [
        'Gir Jungle Safari is closed every year from 16 June to 15 October and reopens on 16 October.',
        'Safari permits are sold ONLY on the official site girlion.gujarat.gov.in; avoid other sites claiming confirmed permits.',
        'Devalia Safari Park (fenced interpretation zone) is closed every Wednesday.',
        'One e-permit covers up to 6 adults plus one child aged 3–12, for one slot on one route. Late arrival at the boarding point cancels the permit. Cancellation rules differ by safari, so read the Terms page on girlion.gujarat.gov.in before booking.',
        'Best season: November to March.'
      ],
      sources: ['https://girlion.gujarat.gov.in/AboutGir.aspx', 'https://girlion.gujarat.gov.in/TermsConditions.aspx'],
      checkedAt: '2026-12-06',
      validUntil: '2027-06-15'
    },
    {
      id: 'corbett',
      title: 'Jim Corbett Tiger Reserve (Ramnagar, Uttarakhand)',
      keys: ['corbett', 'jim corbett', 'dhikala', 'bijrani', 'jhirna', 'ramnagar', 'garjia', 'garjiya'],
      facts: [
        'Bijrani and Garjia zones open for day safaris from about 15 October; Dhikala and most other core zones run about 15 November to 15 June.',
        'Jhirna and Dhela zones are open most of the year, subject to weather.',
        'In Dhikala a day visitor can only take the shared Canter; a private jeep inside Dhikala needs a forest rest house night stay.',
        'Safari and night-stay permits are booked only on the official Corbett Tiger Reserve portal (corbettonline.uk.gov.in; info at corbettgov.org). Dhikala sells out within minutes of release.',
        'Nearest railway station: Ramnagar. Kathgodam is the other common rail-head.'
      ],
      sources: ['https://corbettgov.org', 'https://corbettonline.uk.gov.in', 'https://corbettonline.uk.gov.in/crbt_junglesafari.aspx'],
      checkedAt: '2026-12-06',
      validUntil: '2027-06-15'
    },
    {
      id: 'rohtang-manali',
      title: 'Manali, Rohtang Pass and Atal Tunnel (Himachal Pradesh)',
      keys: ['rohtang', 'manali', 'atal tunnel', 'solang', 'sissu', 'lahaul'],
      facts: [
        'Rohtang Pass is snowbound and closed to tourists from about November to mid-May; the 2026 season opened in mid-May.',
        'Every vehicle going to Rohtang needs an online permit from rohtangpermits.hp.gov.in (the old rohtangpermits.nic.in moved there). Fee is about ₹550 for a car (₹500 permit + ₹50 congestion), with a daily vehicle quota.',
        'Maintenance-day closures (often Tuesday) change each season: check the permit portal for your date.',
        'The Atal Tunnel route to Sissu/Lahaul needs no Rohtang permit, but heavy snow can still shut the road. Check the district administration before driving in winter.'
      ],
      sources: ['https://rohtangpermits.hp.gov.in', 'https://hpkullu.nic.in'],
      checkedAt: '2026-12-27',
      validUntil: '2027-05-31'
    },
    {
      id: 'char-dham-2026',
      title: 'Kedarnath, Badrinath and Char Dham season',
      keys: ['kedarnath', 'badrinath', 'char dham', 'chardham', 'gangotri', 'yamunotri', 'kedar'],
      facts: [
        'The 2026 Kedarnath season ran 22 April to 11 November 2026 (closed on Bhai Dooj). In winter Lord Kedarnath is worshipped at Omkareshwar Temple, Ukhimath.',
        'Gangotri closed on 10 November and Yamunotri on 11 November 2026. Badrinath closed for winter on 16 November 2026, ending the 2026 Char Dham yatra.',
        'The shrines reopen around Akshaya Tritiya (April–May). The Kedarnath opening date is announced on Mahashivratri, so the 2027 date is not yet fixed.',
        'Pilgrim registration with the Uttarakhand government is required for the yatra; register only on the official Uttarakhand tourism portal.'
      ],
      sources: ['https://badrinath-kedarnath.gov.in', 'https://newsonair.gov.in/portals-of-gangotri-dham-to-close-for-winter-season/', 'https://newsonair.gov.in/char-dham-yatra-concludes-with-closure-of-badrinath-dham-for-winter/', 'https://registrationandtouristcare.uk.gov.in'],
      checkedAt: '2026-11-29',
      validUntil: '2027-03-31'
    },
    {
      id: 'rishikesh-rafting',
      title: 'Rishikesh river rafting',
      keys: ['rishikesh', 'rafting', 'shivpuri', 'white water'],
      facts: [
        'Rafting on the Ganga at Rishikesh runs about 10 months a year and is suspended in the monsoon, roughly July to mid-September; it can also pause any day the river nears warning level.',
        'Raft only with licensed operators, wear the life jacket and helmet throughout, and follow the guide.'
      ],
      sources: ['https://www.tribuneindia.com/news/uttarakhand/river-rafting-suspended-in-rishikesh-as-ganga-nears-warning-level'],
      checkedAt: '2026-11-14',
      validUntil: '2027-07-01'
    },
    {
      id: 'mountain-safety',
      title: 'Mountain travel safety (Himalaya)',
      keys: ['altitude', 'ams', 'breathless', 'landslide', 'road closed', 'snowfall', 'black ice', 'mountain sickness', 'monsoon travel'],
      facts: [
        'Altitude sickness: stop climbing; if headache, vomiting or breathlessness gets worse, go down and get medical help at once. Call 112 or 108 in an emergency.',
        'Hill roads are risky after dark and in heavy rain; landslides close roads without notice in the monsoon (about July–September).',
        'Check the district administration or state disaster-management updates before driving, and keep a buffer day for road closures.'
      ],
      sources: ['https://112.gov.in', 'https://ndma.gov.in'],
      checkedAt: '2026-11-14',
      validUntil: '2027-11-14'
    },
    {
      id: 'ghnp-tirthan',
      title: 'Great Himalayan National Park (Tirthan and Sainj valleys, Kullu)',
      keys: ['ghnp', 'great himalayan national park', 'tirthan', 'sainj', 'shairopa', 'gushaini'],
      facts: [
        'Entry to the Great Himalayan National Park is by permit only; you cannot enter without prior permission.',
        'Core-zone permits are issued at the park head office in Shamshi (Kullu); range offices are at Shairopa (Tirthan Valley) and Ropa (Sainj Valley).',
        'Still and video cameras are charged extra. Fees change, so confirm the latest fee with the park authorities (greathimalayannationalpark.org).',
        'Multi-day trekkers must hire certified guides and porters. Open fires are banned and all non-biodegradable litter must be carried out.'
      ],
      sources: ['https://greathimalayannationalpark.org/plan-your-trip/fees-rules-and-guidelines/'],
      checkedAt: '2026-12-06',
      validUntil: '2027-11-15'
    },
    {
      id: 'nainital-zoo',
      title: 'Pt. G.B. Pant High Altitude Zoo, Nainital',
      keys: ['nainital zoo', 'high altitude zoo', 'pant zoo'],
      facts: [
        'The zoo is about 1 km from Nainital bus station, at about 2,100 m; a zoo shuttle runs from the bus station.',
        'It is closed on Mondays, all national holidays, Holi and Diwali.',
        'Timings and ticket prices are not listed on the district site (nainital.nic.in); confirm at the gate.'
      ],
      sources: ['https://nainital.nic.in/tourist-place/zoo/'],
      checkedAt: '2026-12-14',
      validUntil: '2027-12-14'
    },
    {
      id: 'spring-fest-2027',
      title: 'Spring Fest 2027, IIT Kharagpur',
      keys: ['spring fest', 'springfest', 'iit kharagpur', 'kgp fest', 'pronite', 'star nite'],
      facts: [
        'Dates: 21 to 24 January 2027 on the IIT Kharagpur campus. RoamWise is an independent guide, not the organiser.',
        'Registration is ₹2,449 per person: 3 star night passes, shared hostel stay and the SF Kit, 21 to 25 January. Meals are extra. Cancel by 15 January 2027 for a 75% refund.',
        'Star nights start at 7 pm at the Pronites Ground: Anubhav Night on 22 January, EDM Night on 23 January, Pal Night on 24 January. As of 1 January 2027 no artist was announced; never guess one.',
        'Reach before 6 pm: the registration and stay desk is shut from 6 pm to 11 pm on fest nights. Carry a college ID.',
        'Howrah to Kharagpur is about 2 hours by train. The fest runs free buses from Kharagpur station to campus, about 5 km.',
        'The timetable is tentative. Official site: springfest.in. For a plan by taste, ask the RoamWise home page to plan my Spring Fest.'
      ],
      sources: ['https://springfest.in/accommodation', 'https://springfest.in/schedule', 'https://springfest.in/faq'],
      checkedAt: '2027-01-01',
      validUntil: '2027-01-25'
    },
    {
      id: 'booking-safety',
      title: 'Booking scams and safe payments',
      keys: ['scam', 'fraud', 'fake', 'is this legit', 'genuine', 'cheated', 'advance payment'],
      facts: [
        'Park permits (Gir, Corbett), Rohtang permits and Char Dham registration are sold only on official government sites; agents can help but cannot guarantee quota.',
        'Pay RoamWise only on roamwise.co.in checkout or a payment link that opens on roamwise.co.in. RoamWise never asks for OTPs, card PINs or UPI PINs.',
        'Report cyber fraud at cybercrime.gov.in or call 1930.'
      ],
      sources: ['https://cybercrime.gov.in'],
      checkedAt: '2026-11-14',
      validUntil: '2027-11-14'
    }
  ]
};
