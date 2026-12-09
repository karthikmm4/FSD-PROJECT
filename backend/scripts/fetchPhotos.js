const fs = require('fs');
const path = require('path');

const LANDMARK_TITLES = {
  Gokarna: ['Om Beach', 'Gokarna, Karnataka'],
  Murudeshwar: ['Murdeshwar', 'Murudeshwar Temple'],
  Udupi: ['Malpe', 'Udupi Sri Krishna Matha'],
  Mangalore: ['Panambur Beach', 'Mangalore'],
  Maravanthe: ['Maravanthe'],
  Coorg: ['Abbey Falls', 'Kodagu district'],
  Chikmagalur: ['Mullayanagiri', 'Chikkamagaluru'],
  Sakleshpur: ['Manjarabad Fort', 'Sakleshpur'],
  Agumbe: ['Agumbe'],
  Kudremukh: ['Kudremukh'],
  'Jog Falls': ['Jog Falls'],
  Sirsi: ['Unchalli Falls', 'Sirsi, Karnataka'],
  Dandeli: ['Dandeli', 'Kali River (Karnataka)'],
  Hampi: ['Hampi', 'Virupaksha Temple, Hampi'],
  Badami: ['Badami cave temples'],
  Aihole: ['Aihole', 'Durga temple, Aihole'],
  Pattadakal: ['Pattadakal'],
  Bijapur: ['Gol Gumbaz', 'Bijapur'],
  Belgaum: ['Gokak Falls', 'Belagavi'],
  Mysore: ['Mysore Palace'],
  Bengaluru: ['Vidhana Soudha', 'Lalbagh Botanical Garden'],
  Chamarajanagar: ['Bandipur National Park', 'Biligiriranga Hills'],
  Shivamogga: ['Kodachadri', 'Sakrebyle Elephant Camp', 'Shivamogga'],
  Hassan: ['Chennakeshava Temple, Belur', 'Hoysaleswara Temple'],
  Ramanagara: ['Ramanagara', 'Ramadevara Betta'],
  Karwar: ['Karwar', 'Devbagh'],
  Kundapura: ['Kundapura'],
  Ballari: ['Ballari Fort', 'Ballari'],
  'Bengaluru Rural': ['Devanahalli Fort', 'Nandi Hills, India'],
  Bidar: ['Bidar Fort'],
  Chikkaballapura: ['Nandi Hills, India', 'Skandagiri'],
  Chitradurga: ['Chitradurga Fort'],
  Davanagere: ['Harihareshwara Temple', 'Davanagere'],
  Dharwad: ['Dharwad', 'Hubballi-Dharwad'],
  Gadag: ['Trikuteshwara temple, Gadag', 'Lakkundi'],
  Haveri: ['Mukteshwara Temple, Chaudayyadanapura', 'Haveri district', 'Ranebennur'],
  Kalaburagi: ['Gulbarga Fort', 'Kalaburagi'],
  Kolar: ['Antharagange', 'Someshwara Temple, Kolar'],
  Koppal: ['Anjanadri Hill', 'Koppal'],
  Mandya: ['Shivanasamudra Falls', 'Ranganathittu Bird Sanctuary'],
  Raichur: ['Raichur Fort', 'Raichur'],
  Tumakuru: ['Devarayanadurga', 'Madhugiri'],
  Yadgir: ['Yadgir Fort', 'Yadgir']
};

async function fetchWikiImage(title) {
  const url = new URL('https://en.wikipedia.org/w/api.php');
  url.searchParams.set('action', 'query');
  url.searchParams.set('titles', title);
  url.searchParams.set('prop', 'pageimages');
  url.searchParams.set('piprop', 'thumbnail');
  url.searchParams.set('pithumbsize', '800');
  url.searchParams.set('redirects', '1');
  url.searchParams.set('format', 'json');

  const res = await fetch(url.toString(), {
    headers: { 'User-Agent': 'FootprintTravelPlanner/1.0 (https://localhost)' },
    signal: AbortSignal.timeout(8000)
  });
  if (!res.ok) return null;
  const data = await res.json();
  const pages = data?.query?.pages || {};
  for (const page of Object.values(pages)) {
    const src = page?.thumbnail?.source;
    if (src && !src.toLowerCase().endsWith('.svg')) {
      return src;
    }
  }
  return null;
}

async function main() {
  const result = {};
  for (const [name, titles] of Object.entries(LANDMARK_TITLES)) {
    let found = null;
    for (const title of titles) {
      found = await fetchWikiImage(title);
      if (found) break;
    }
    if (!found) {
      found = await fetchWikiImage(name);
    }
    result[name] = found || 'assets/mountains.jpg';
    console.log(`${found ? '✔' : '✖'} ${name}: ${result[name]}`);
  }

  const outPath = path.join(__dirname, 'destinationPhotos.json');
  fs.writeFileSync(outPath, JSON.stringify(result, null, 2));
  console.log(`Saved ${Object.keys(result).length} destination photos to ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
