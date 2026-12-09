/**
 * Karnataka destination dataset covering ALL 31 official districts of Karnataka.
 * Preserves the original 27 destinations and adds the remaining districts with real
 * attractions, hidden gems, local dishes, and best seasons.
 *
 * Note: Run `npm run enrich` (with GEOAPIFY_API_KEY in backend/.env)
 * to populate verified coordinates for individual attractions/gems, real nearby
 * restaurants, and real stays directly into MongoDB.
 */

const destinationPhotos = require('./destinationPhotos.json');

const RAW_DESTINATIONS = [
  // Format: [name, district, region, tags, bestSeason, averageDailyBudget, latitude, longitude, popularAttractions, hiddenGems, localFood]
  ['Gokarna', 'Uttara Kannada', 'Coastal', ['beach', 'budget'], 'Oct–Mar', 2200, 14.53, 74.32, 'Om Beach, Mahabaleshwar Temple, Kudle Beach', 'Belekan Beach, Half Moon Beach, Paradise cove viewpoint', 'Fish thali'],
  ['Murudeshwar', 'Uttara Kannada', 'Coastal', ['beach'], 'Oct–Feb', 2400, 14.09, 74.49, 'Shiva statue, Murudeshwar temple, Netrani view', 'Apsarakonda Falls, Kurudumale ghat viewpoint', 'Coastal seafood'],
  ['Udupi', 'Udupi', 'Coastal', ['beach', 'budget'], 'Oct–Mar', 2000, 13.34, 74.74, 'Krishna Matha, Malpe Beach, St Mary’s Island', 'Kodi Bengre, Kapu lighthouse, Padukere beach', 'Udupi dosa'],
  ['Mangalore', 'Dakshina Kannada', 'Coastal', ['beach'], 'Nov–Feb', 2300, 12.91, 74.86, 'Panambur Beach, Kadri temple, St Aloysius Chapel', 'Tannirbhavi sunset, Sasihithlu beach', 'Neer dosa & ghee roast'],
  ['Maravanthe', 'Udupi', 'Coastal', ['beach'], 'Oct–Mar', 2000, 13.71, 74.64, 'Maravanthe beach road, Sowparnika river', 'Turtle Bay viewpoint, Trasi Beach', 'Kundapur chicken'],
  ['Coorg', 'Kodagu', 'Malnad', ['mountain', 'waterfall', 'adventure'], 'Oct–Mar', 3200, 12.42, 75.74, 'Abbey Falls, Raja’s Seat, Dubare Elephant Camp', 'Mandalpatti, Chelavara Falls, coffee estate trails', 'Pandi curry'],
  ['Chikmagalur', 'Chikkamagaluru', 'Malnad', ['mountain', 'waterfall', 'adventure'], 'Sep–Mar', 2800, 13.32, 75.77, 'Mullayanagiri, Baba Budangiri, Kemmanagundi', 'Hirekolale Lake, Jhari Falls, Kavikal Gandi', 'Malnad coffee & akki roti'],
  ['Sakleshpur', 'Hassan', 'Malnad', ['mountain', 'adventure', 'budget'], 'Oct–Feb', 2500, 12.94, 75.78, 'Manjarabad Fort, Bisle Ghat, Hemavathi', 'Jenukal Gudda, Kagneri viewpoint', 'Estate-style breakfast'],
  ['Agumbe', 'Shivamogga', 'Malnad', ['mountain', 'waterfall', 'wildlife'], 'Jun–Feb', 2400, 13.5, 75.09, 'Sunset view point, Onake Abbi Falls, Kundadri', 'Barkana Falls viewpoint, rainforest research trails', 'Local home meals'],
  ['Kudremukh', 'Chikkamagaluru', 'Malnad', ['mountain', 'wildlife', 'adventure'], 'Oct–Feb', 2600, 13.22, 75.25, 'Kudremukh peak, Lakya Dam, Hanuman Gundi Falls', 'Kadambi Falls (with permitted guides)', 'Plantation meals'],
  ['Jog Falls', 'Shivamogga', 'Malnad', ['waterfall', 'mountain'], 'Jul–Dec', 2300, 14.23, 74.81, 'Jog Falls view, Linganmakki Dam, Sharavathi', 'Sathodi Falls, Magod Falls', 'Sagar thali'],
  ['Sirsi', 'Uttara Kannada', 'Malnad', ['waterfall', 'budget'], 'Oct–Feb', 2000, 14.62, 74.84, 'Marikamba temple, Unchalli Falls, Sahasralinga', 'Burude Falls, Shivaganga Falls', 'Areca-belt meals'],
  ['Dandeli', 'Uttara Kannada', 'Malnad', ['wildlife', 'adventure'], 'Oct–Feb', 2900, 15.25, 74.62, 'Kali river rafting, Supa Dam, Dandeli sanctuary', 'Syntheri Rocks, Kavala Caves (guided)', 'Uttara Kannada meals'],
  ['Hampi', 'Vijayanagara', 'North', ['history', 'budget'], 'Oct–Feb', 2200, 15.34, 76.46, 'Virupaksha Temple, Vittala Temple, Hemakuta Hill', 'Anegundi village, Sanapur lake, Matanga sunrise', 'Banana-leaf thali'],
  ['Badami', 'Bagalkote', 'North', ['history', 'budget'], 'Oct–Feb', 1800, 15.92, 75.68, 'Cave temples, Agastya lake, Bhutanatha', 'Mahakuta temples, Banashankari', 'Jolada rotti'],
  ['Aihole', 'Bagalkote', 'North', ['history', 'budget'], 'Oct–Feb', 1700, 15.97, 75.88, 'Durga Temple, Lad Khan Temple', 'Ravanaphadi cave, Meguti hill', 'Jowar meals'],
  ['Pattadakal', 'Bagalkote', 'North', ['history', 'budget'], 'Oct–Feb', 1700, 15.95, 75.82, 'Virupaksha, Sangameshwara temples', 'Mahakuta, Alampur side trip', 'Khanavali meals'],
  ['Bijapur', 'Vijayapura', 'North', ['history', 'budget'], 'Oct–Feb', 1800, 16.83, 75.71, 'Gol Gumbaz, Ibrahim Rauza, Bara Kaman', 'Malik-e-Maidan, Upli Burj', 'Bijapur kebab & holige'],
  ['Belgaum', 'Belagavi', 'North', ['waterfall', 'history', 'budget'], 'Jun–Feb', 1900, 15.85, 74.5, 'Belgaum Fort, Gokak Falls, Kamal Basadi', 'Godachinamalki Falls, Hidkal Dam', 'Kunda sweet'],
  ['Mysore', 'Mysuru', 'South', ['history', 'budget'], 'Oct–Mar', 2400, 12.3, 76.65, 'Mysore Palace, Chamundi Hill, Brindavan', 'Srirangapatna, Melkote, Kukkarahalli lake', 'Mysore pak & masala dosa'],
  ['Bengaluru', 'Bengaluru Urban', 'South', ['budget'], 'Oct–Feb', 3000, 12.97, 77.59, 'Lalbagh, Cubbon Park, Vidhana Soudha', 'Nandi Hills sunrise, Savandurga', 'Filter coffee & benne dosa'],
  ['Chamarajanagar', 'Chamarajanagara', 'South', ['wildlife', 'adventure'], 'Oct–Mar', 2200, 11.92, 76.94, 'BR Hills, Gopalaswamy Betta, Bandipur', 'Male Mahadeshwara Hills, Hogenakkal side', 'Ragi mudde'],
  ['Shivamogga', 'Shivamogga', 'South', ['waterfall', 'wildlife'], 'Jun–Feb', 2200, 13.93, 75.57, 'Tyavarekoppa Safari, Sakrebyle, Gajanur Dam', 'Kodachadri trails, Honnemaradu', 'Shimoga thali'],
  ['Hassan', 'Hassan', 'South', ['history'], 'Oct–Mar', 2100, 13.0, 76.1, 'Belur, Halebidu, Shravanabelagola', 'Doddagaddavalli, Hoysala village temples', 'Hassan meals'],
  ['Ramanagara', 'Ramanagara', 'South', ['adventure', 'history'], 'Oct–Feb', 2000, 12.72, 77.28, 'Ramadevara Betta, Janapada Loka', 'Savandurga, Manchanabele reservoir', 'Channapatna toy town snacks'],
  ['Karwar', 'Uttara Kannada', 'Coastal', ['beach', 'budget'], 'Oct–Mar', 2000, 14.81, 74.13, 'Rabindranath Tagore Beach, Devbagh', 'Kurumgad Island, Sadashivgad viewpoint', 'Karwari fish curry'],
  ['Kundapura', 'Udupi', 'Coastal', ['beach', 'budget'], 'Oct–Mar', 1900, 13.63, 74.69, 'Kundapura beach, Kodi', 'Kodi Kanyana coast, Maravanthe road', 'Kundapur ghee roast'],

  // Additional destinations ensuring 100% coverage of all 31 Karnataka districts
  ['Ballari', 'Ballari', 'North', ['history', 'wildlife', 'budget'], 'Oct–Feb', 1900, 15.14, 76.92, 'Ballari Fort, Kumaraswamy Temple Sandur, Daroji Sloth Bear Sanctuary', 'Ramgad Fort, Sandur hills viewpoint, Narihalla Dam', 'Jolada rotti & mirchi bajji'],
  ['Bengaluru Rural', 'Bengaluru Rural', 'South', ['adventure', 'history', 'budget'], 'Oct–Feb', 1800, 13.25, 77.71, 'Devanahalli Fort, Bhoga Nandeeshwara Temple, Grover Zampa Vineyards', 'Makalidurga Fort trail, Ghati Subramanya, Shivagange peak', 'Ragi mudde & nati meals'],
  ['Bidar', 'Bidar', 'North', ['history', 'budget'], 'Oct–Feb', 1800, 17.91, 77.52, 'Bidar Fort, Bahmani Tombs Ashtoor, Guru Nanak Jhira Sahib', 'Narasimha Jhira Cave Temple, Papnash Shiva Temple, Chaukhandi', 'Bidar tahari & kebab'],
  ['Chikkaballapura', 'Chikkaballapura', 'South', ['mountain', 'adventure', 'budget'], 'Sep–Feb', 1800, 13.43, 77.73, 'Nandi Hills, Skandagiri, Bhoga Nandeeshwara Temple', 'Avalabetta Hilltop, Gudibande Fort, Srinivasa Sagara Dam', 'Avarekalu meals & masala dosa'],
  ['Chitradurga', 'Chitradurga', 'South', ['history', 'adventure', 'budget'], 'Oct–Feb', 1900, 14.23, 76.4, 'Chitradurga Fort, Chandravalli Caves, Vani Vilas Sagar Dam', 'Jogimatti Forest Reserve, Adumalleshwara hills, Gayatri Reservoir', 'Benne dosa & jolada rotti'],
  ['Davanagere', 'Davanagere', 'South', ['history', 'budget'], 'Oct–Feb', 1800, 14.46, 75.92, 'Kunduvada Lake, Harihareshwara Temple, Shanti Sagara (Sulekere)', 'Bathi Gudda viewpoint, Bagali Kalleshwara Temple, Kondajji Lake', 'Davanagere benne dosa'],
  ['Dharwad', 'Dharwad', 'North', ['history', 'budget'], 'Oct–Feb', 1900, 15.46, 75.01, 'Unkal Lake, Nrupatunga Betta, Chandramouleshwara Temple', 'Sadhankeri Park, Kelageri Lake, Kalghatgi Temple', 'Dharwad pedha & girmit'],
  ['Gadag', 'Gadag', 'North', ['history', 'wildlife', 'budget'], 'Oct–Feb', 1700, 15.43, 75.63, 'Trikuteshwara Temple, Lakkundi Temples, Magadi Bird Sanctuary', 'Kappatagudda Hills, Dambal Dodda Basappa Temple, Sudi twin-tower temple', 'Jolada rotti & shenga chutney'],
  ['Haveri', 'Haveri', 'North', ['wildlife', 'history', 'budget'], 'Oct–Feb', 1700, 14.79, 75.4, 'Bankapura Peacock Sanctuary, Siddheswara Temple, Galaganatha Temple', 'Ranebennur Blackbuck Sanctuary, Mukteshwara Temple, Savanur stepwells', 'Byadagi chilli meals & rotti'],
  ['Kalaburagi', 'Kalaburagi', 'North', ['history', 'budget'], 'Oct–Feb', 1900, 17.33, 76.83, 'Gulbarga Fort, Haft Gumbaz, Khwaja Bande Nawaz Dargah', 'Chandrampalli Dam, Sannati Buddhist site, Koranti Hanuman Temple', 'Tahari & jolada rotti'],
  ['Kolar', 'Kolar', 'South', ['history', 'adventure', 'budget'], 'Oct–Feb', 1700, 13.14, 78.13, 'Someshwara Temple, Antharagange Caves, Kotilingeshwara Temple', 'Kolaramma Temple, Markandeya Hill, Kurudumale Ganesha Temple', 'Ragi mudde & avarekalu'],
  ['Koppal', 'Koppal', 'North', ['history', 'budget'], 'Oct–Feb', 1800, 15.35, 76.15, 'Anjanadri Hill, Koppal Fort, Mahadeva Temple Itagi', 'Anegundi Riverside, Huligemma Temple, Pampa Sarovara', 'Jolada rotti & ennegayi'],
  ['Mandya', 'Mandya', 'South', ['wildlife', 'waterfall', 'history', 'budget'], 'Oct–Mar', 1900, 12.52, 76.9, 'Ranganathittu Bird Sanctuary, Shivanasamudra Falls, Krishnaraja Sagara', 'Melukote Cheluvanarayana Temple, Kokrebellur Pelicanry, Thonnur Lake', 'Maddur vada & ragi mudde'],
  ['Raichur', 'Raichur', 'North', ['history', 'budget'], 'Oct–Feb', 1800, 16.21, 77.36, 'Raichur Fort, Ek Minar Ki Masjid, Maski Ashoka Edict', 'Jaladurga Fort, Naradagadde Island, Mudgal Fort', 'Jowar bhakri & spicy chutney'],
  ['Tumakuru', 'Tumakuru', 'South', ['adventure', 'history', 'budget'], 'Oct–Feb', 1800, 13.34, 77.1, 'Devarayanadurga, Siddaganga Matha, Madhugiri Fort', 'Namada Chilume, Pavagada Fort, Markonahalli Dam', 'Tatte idli & ragi mudde'],
  ['Yadgir', 'Yadgir', 'North', ['history', 'waterfall', 'budget'], 'Oct–Feb', 1700, 16.77, 77.14, 'Yadgir Fort, Wagingera Fort, Sleeping Buddha Hill', 'Chintanalli Gavi Siddheshwara, Hattikuni Reservoir, Dhab Dabi Falls', 'Jolada rotti & khadak rotti']
];

const TAG_TO_INTERESTS = {
  beach: ['Beaches', 'Photography', 'Relaxation'],
  mountain: ['Nature and waterfalls', 'Trekking', 'Photography'],
  waterfall: ['Nature and waterfalls', 'Photography'],
  history: ['Historical places', 'Food and culture', 'Photography'],
  wildlife: ['Wildlife', 'Nature and waterfalls'],
  adventure: ['Adventure', 'Trekking'],
  budget: ['Relaxation', 'Food and culture']
};

const PERMISSION_KEYWORDS = ['permit', 'permitted', 'guided', 'guide', 'research', 'sanctuary', 'reserve', 'forest', 'cave', 'skandagiri', 'makalidurga'];

const GEM_OVERRIDES = {
  Mandalpatti: {
    description: 'Misty high-altitude ridge near Madikeri offering sweeping views of Pushpagiri hills.',
    accessNote: 'Jeep tracks can be steep; check local forest checkpost entry timings and weather conditions.'
  },
  'Chelavara Falls': {
    description: 'Scenic waterfall tucked inside Coorg coffee country near Cheyyandane.',
    accessNote: 'Slippery rocks around the plunge pool; stay on marked viewing paths.'
  },
  'Coffee estate trails': {
    description: 'Shaded plantation footpaths showcasing Coorg Arabica and Robusta cultivation.',
    requiresPermission: true,
    accessNote: 'Private estates require prior permission or a guided estate walk with the host.'
  },
  'Belekan Beach': {
    description: 'Quiet cove south of Gokarna known for calm shoreline walks and fishing boats.',
    accessNote: 'Carry drinking water and take back all litter; coastal currents vary seasonally.'
  },
  'Half Moon Beach': {
    description: 'Secluded crescent-shaped beach accessible via coastal hill trails or local boat.',
    accessNote: 'Trail passes along cliff edges—walk in daylight with sturdy footwear.'
  },
  'Paradise cove viewpoint': {
    description: 'Rocky headland overlooking Paradise Beach and the Arabian Sea.',
    accessNote: 'Steep rocky path; avoid cliff edges during high winds or monsoon rain.'
  },
  'Kadambi Falls (with permitted guides)': {
    description: 'Cascading waterfall inside Kudremukh National Park surrounded by shola forest.',
    requiresPermission: true,
    accessNote: 'Located inside protected forest limits; entry requires forest department permission and a permitted guide.'
  },
  'Kavala Caves (guided)': {
    description: 'Ancient limestone caves set deep inside the Kali Tiger Reserve forest.',
    requiresPermission: true,
    accessNote: 'Requires forest department entry permission and an authorised local guide.'
  },
  'rainforest research trails': {
    description: 'Biodiverse Western Ghats forest paths near Agumbe’s monsoon belt.',
    requiresPermission: true,
    accessNote: 'Restricted/research zones require prior permission from forest authorities or local research stations.'
  },
  'Makalidurga Fort trail': {
    description: 'Hilltop fort trek near Doddaballapura overlooking Gundal lake and railway curve.',
    requiresPermission: true,
    accessNote: 'Forest/trek booking rules apply via Karnataka Eco-Tourism portal; avoid walking along active railway tracks.'
  },
  'Jogimatti Forest Reserve': {
    description: 'Cool hill forest reserve near Chitradurga with wind turbines and wildlife.',
    requiresPermission: true,
    accessNote: 'Entry passes and timings are managed by Karnataka Forest Department at the checkpost.'
  },
  'Ranebennur Blackbuck Sanctuary': {
    description: 'Grassland wildlife sanctuary in Haveri district protecting blackbucks and great Indian bustard habitat.',
    requiresPermission: true,
    accessNote: 'Forest department entry rules and visiting hours apply.'
  }
};

const GEM_OVERRIDES_LOWER = Object.fromEntries(
  Object.entries(GEM_OVERRIDES).map(([k, v]) => [k.toLowerCase(), v])
);

function buildInterests(tags) {
  const set = new Set();
  tags.forEach((tag) => {
    (TAG_TO_INTERESTS[tag] || []).forEach((item) => set.add(item));
  });
  return Array.from(set);
}

const destinationsData = RAW_DESTINATIONS.map((row) => {
  const [name, district, region, tags, bestSeason, averageDailyBudget, latitude, longitude, attrStr, gemsStr, localFood] = row;
  const popularAttractions = attrStr.split(', ').map((s) => s.trim()).filter(Boolean);
  const gemNames = gemsStr.split(', ').map((s) => s.trim()).filter(Boolean);
  const interests = buildInterests(tags);

  const hiddenGems = gemNames.map((gemName) => {
    const lower = gemName.toLowerCase();
    const override = GEM_OVERRIDES_LOWER[lower] || {};
    const needsPermit =
      typeof override.requiresPermission === 'boolean'
        ? override.requiresPermission
        : PERMISSION_KEYWORDS.some((kw) => lower.includes(kw));

    return {
      name: gemName,
      description:
        override.description ||
        `Lesser-known spot in ${district} district near ${name}, ideal for travellers looking beyond the main crowds.`,
      coordinatesVerified: false,
      interests,
      requiresPermission: needsPermit,
      accessNote:
        override.accessNote ||
        (needsPermit
          ? 'Verify forest/local authority permission or arrange an authorised local guide before visiting.'
          : 'Check local access conditions and daylight hours before heading out.'),
      responsibleTourism:
        'Carry back all waste, avoid single-use plastics, stay on marked paths, and respect local village and temple customs.'
    };
  });

  return {
    name,
    district,
    region,
    description: `${name} (${district} district) blends well-known sights with quiet corners just off the usual trail.`,
    category: tags,
    tags,
    popularAttractions,
    hiddenGems,
    bestSeason,
    averageDailyBudget,
    latitude,
    longitude,
    localFood,
    image: destinationPhotos[name] || 'assets/mountains.jpg',
    dataVerified: false
  };
});

module.exports = destinationsData;
