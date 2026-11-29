/* Live conditions, pure helpers (no network): MET Norway forecast -> RoamWise summary and an
   Open-Meteo-shaped answer (so existing site code keeps working after the switch), NDMA SACHET RSS
   and USGS quake parsing, and matching alerts / road advisories to a place.
   Sources and licences:
   - Weather: MET Norway Locationforecast 2.0 (CC BY 4.0, commercial use allowed; identifying
     User-Agent and >= 3 h caching outside the Nordics are required by its terms).
   - Disaster alerts: NDMA SACHET all-India CAP RSS (marked public domain).
   - Earthquakes: USGS GeoJSON feed (US government, public domain).
   - Road advisories: RoamWise's own data/conditions.json (sourced and dated by the advisory scout). */

export const MET_UA = 'RoamWise/1.0 (+https://roamwise.co.in; support@roamwise.co.in)';
export const MET_CACHE_SECONDS = 3 * 3600;

/* One cache cell per 0.1 degree (~11 km): fine for a travel forecast, kind to the provider. */
export function cell(lat, lon){
  const la = Math.round(Number(lat) * 10) / 10, lo = Math.round(Number(lon) * 10) / 10;
  if(!isFinite(la) || !isFinite(lo) || Math.abs(la) > 85 || Math.abs(lo) > 180) return null;
  return { la, lo, key: la.toFixed(1) + ',' + lo.toFixed(1) };
}

/* Local clock for day buckets: India uses IST; elsewhere the solar offset to the nearest half hour. */
export function utcOffsetHours(lat, lon){
  if(lat >= 6 && lat <= 37.6 && lon >= 68 && lon <= 97.5) return 5.5;
  return Math.round(Number(lon) / 15 * 2) / 2 || 0;
}

/* MET symbol_code -> WMO weather code (what Open-Meteo returned; site icons key off these). */
export function wmoFromSymbol(sym){
  const s = String(sym || '').replace(/_(day|night|polartwilight)$/, '');
  if(/thunder/.test(s)) return 95;
  if(/heavysnow/.test(s)) return 75;
  if(/lightsnow/.test(s)) return 71;
  if(/snow/.test(s)) return /showers/.test(s) ? 85 : 73;
  if(/sleet/.test(s)) return 68;
  if(/heavyrain/.test(s)) return /showers/.test(s) ? 82 : 65;
  if(/lightrain/.test(s)) return /showers/.test(s) ? 80 : 61;
  if(/rain/.test(s)) return /showers/.test(s) ? 81 : 63;
  if(s === 'fog') return 45;
  if(s === 'cloudy') return 3;
  if(s === 'partlycloudy') return 2;
  if(s === 'fair') return 1;
  if(s === 'clearsky') return 0;
  return 3;
}

const LABEL = { 0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Cloudy', 45: 'Fog', 61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 68: 'Sleet', 71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 80: 'Light showers', 81: 'Showers', 82: 'Heavy showers', 85: 'Snow showers', 95: 'Thunderstorm' };
export function wmoLabel(code){ return LABEL[code] || 'Cloudy'; }

function localDate(iso, off){ return new Date(Date.parse(iso) + off * 3600e3).toISOString().slice(0, 10); }
function localHour(iso, off){ return new Date(Date.parse(iso) + off * 3600e3).getUTCHours(); }

/* Daily rows from a MET timeseries: min/max temp, rain total, highest rain chance, midday symbol. */
export function metDays(met, lat, lon, days){
  const ts = (met && met.properties && met.properties.timeseries) || [], off = utcOffsetHours(lat, lon), out = new Map();
  for(const t of ts){
    const d = localDate(t.time, off), h = localHour(t.time, off), det = (t.data && t.data.instant && t.data.instant.details) || {};
    const n1 = t.data && t.data.next_1_hours, n6 = t.data && t.data.next_6_hours;
    let row = out.get(d);
    if(!row){ row = { date: d, tmin: Infinity, tmax: -Infinity, rain: 0, rainHrs: 0, pop: null, sym: '', symHour: 99, wind: 0 }; out.set(d, row); }
    if(isFinite(det.air_temperature)){ row.tmin = Math.min(row.tmin, det.air_temperature); row.tmax = Math.max(row.tmax, det.air_temperature); }
    if(isFinite(det.wind_speed)) row.wind = Math.max(row.wind, det.wind_speed);
    // Hourly rain while hourly steps exist; 6-hourly blocks afterwards (counted once per block start).
    if(n1 && n1.details && isFinite(n1.details.precipitation_amount)){ row.rain += n1.details.precipitation_amount; row.rainHrs++; }
    else if(n6 && n6.details && isFinite(n6.details.precipitation_amount)) row.rain += n6.details.precipitation_amount; // 6-hourly steps never overlap
    const p = (n1 && n1.details && n1.details.probability_of_precipitation) ?? (n6 && n6.details && n6.details.probability_of_precipitation);
    if(isFinite(p)) row.pop = Math.max(row.pop == null ? 0 : row.pop, p);
    const sym = (n1 && n1.summary && n1.summary.symbol_code) || (n6 && n6.summary && n6.summary.symbol_code);
    if(sym && Math.abs(h - 12) < Math.abs(row.symHour - 12)){ row.sym = sym; row.symHour = h; }
  }
  return [...out.values()].filter(r => isFinite(r.tmin)).slice(0, days || 7).map(r => ({
    date: r.date, tmin: Math.round(r.tmin * 10) / 10, tmax: Math.round(r.tmax * 10) / 10, rain: Math.round(r.rain * 10) / 10,
    pop: r.pop == null ? null : Math.round(r.pop), code: wmoFromSymbol(r.sym), wind: Math.round(r.wind * 10) / 10
  }));
}

export function metNow(met){
  const t = met && met.properties && met.properties.timeseries && met.properties.timeseries[0];
  if(!t) return null;
  const d = t.data.instant.details || {}, n1 = t.data.next_1_hours || t.data.next_6_hours || {};
  const temp = d.air_temperature, wind = d.wind_speed, rh = d.relative_humidity;
  return { time: t.time, temp, wind, humidity: rh, code: wmoFromSymbol(n1.summary && n1.summary.symbol_code), rain: (n1.details && n1.details.precipitation_amount) || 0, feels: feelsLike(temp, wind, rh) };
}

/* Wind chill below 10 C, a simple heat index above 27 C, otherwise the air temperature. */
export function feelsLike(t, windMs, rh){
  if(!isFinite(t)) return null;
  const v = (windMs || 0) * 3.6;
  if(t <= 10 && v > 4.8) return Math.round((13.12 + 0.6215 * t - 11.37 * Math.pow(v, 0.16) + 0.3965 * t * Math.pow(v, 0.16)) * 10) / 10;
  if(t >= 27 && isFinite(rh)) return Math.round((t + 0.33 * (rh / 100 * 6.105 * Math.exp(17.27 * t / (237.7 + t))) - 0.7 * (windMs || 0) - 4) * 10) / 10;
  return t;
}

/* Travel flags per day: what changes a plan. */
export function dayFlags(day){
  const f = [];
  if(day.code === 95) f.push('storm');
  if(day.rain >= 25) f.push('heavy-rain'); else if(day.rain >= 8 || (day.pop != null && day.pop >= 70)) f.push('rain');
  if([71, 73, 75, 85, 68].includes(day.code) || (day.rain >= 1 && day.tmax <= 1)) f.push('snow');
  if(day.wind >= 15) f.push('wind');
  if(day.tmin <= -5) f.push('cold');
  if(day.tmax >= 38) f.push('heat');
  return f;
}

/* Open-Meteo-shaped answer for the subset the site asks for. Missing rain chance stays null. */
export function openMeteoCompat(met, lat, lon, q){
  const days = Math.max(1, Math.min(7, parseInt(q.forecast_days || '7', 10) || 7));
  const rows = metDays(met, lat, lon, days), now = metNow(met), off = utcOffsetHours(lat, lon);
  const coords = (met && met.geometry && met.geometry.coordinates) || [lon, lat, null];
  const out = { latitude: lat, longitude: lon, elevation: coords[2], utc_offset_seconds: off * 3600, timezone: off === 5.5 ? 'Asia/Kolkata' : 'GMT', source: 'MET Norway (CC BY 4.0) via RoamWise' };
  if(now){
    out.current_weather = { temperature: now.temp, windspeed: Math.round(now.wind * 3.6 * 10) / 10, weathercode: now.code, time: now.time };
    out.current = { time: now.time, temperature_2m: now.temp, apparent_temperature: now.feels, weather_code: now.code, wind_speed_10m: Math.round(now.wind * 3.6 * 10) / 10, precipitation: now.rain, relative_humidity_2m: now.humidity };
  }
  out.daily = {
    time: rows.map(r => r.date), temperature_2m_max: rows.map(r => r.tmax), temperature_2m_min: rows.map(r => r.tmin),
    precipitation_sum: rows.map(r => r.rain), precipitation_probability_max: rows.map(r => r.pop), weather_code: rows.map(r => r.code), weathercode: rows.map(r => r.code)
  };
  return out;
}

/* ---------- Alerts ---------- */
function tag(xml, name){ const m = new RegExp('<' + name + '[^>]*>([\\s\\S]*?)</' + name + '>', 'i').exec(xml); return m ? decode(m[1].replace(/<!\[CDATA\[|\]\]>/g, '').trim()) : ''; }
function decode(s){ return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&'); }

export function parseSachetRss(xml, nowMs, keepHours){
  const out = [], cutoff = (nowMs || Date.now()) - (keepHours || 24) * 3600e3;
  for(const m of String(xml || '').matchAll(/<item>([\s\S]*?)<\/item>/gi)){
    const it = m[1], when = Date.parse(tag(it, 'pubDate'));
    if(!isFinite(when) || when < cutoff) continue;
    const author = tag(it, 'author'), agency = (/\(([^)]+)\)/.exec(author) || [])[1] || 'NDMA';
    const link = tag(it, 'link');
    out.push({ title: tag(it, 'title').replace(/\s+/g, ' ').slice(0, 400), cat: tag(it, 'category'), agency: agency.slice(0, 80), at: new Date(when).toISOString(),
      link: /^https:\/\/sachet\.ndma\.gov\.in\//.test(link) ? link : 'https://sachet.ndma.gov.in/' });
  }
  return out.slice(0, 400);
}

export function parseUsgs(geo, nowMs, keepHours){
  const cutoff = (nowMs || Date.now()) - (keepHours || 72) * 3600e3;
  return ((geo && geo.features) || []).map(f => ({ mag: f.properties.mag, place: String(f.properties.place || '').slice(0, 120), at: new Date(f.properties.time).toISOString(), t: f.properties.time,
    la: f.geometry.coordinates[1], lo: f.geometry.coordinates[0], url: /^https:\/\/earthquake\.usgs\.gov\//.test(f.properties.url || '') ? f.properties.url : 'https://earthquake.usgs.gov/' }))
    .filter(q => q.t >= cutoff && q.la >= 0 && q.la <= 40 && q.lo >= 60 && q.lo <= 100).map(({ t, ...q }) => q);
}

export function km(a, b, c, d){
  const p = Math.PI / 180, x = Math.sin((c - a) * p / 2), y = Math.sin((d - b) * p / 2);
  return 2 * 6371 * Math.asin(Math.sqrt(x * x + Math.cos(a * p) * Math.cos(c * p) * y * y));
}

function words(s){ return String(s || '').toLowerCase().replace(/[^a-zऀ-ॿ ]+/g, ' ').trim(); }

/* SACHET titles name the area ("... over Uttarakhand", "... in Pithoragarh district"). Match on whole words. */
export function alertsFor(snapshot, place){
  const names = [place.district, place.state, place.name].map(words).filter(n => n.length >= 4);
  const sachet = ((snapshot && snapshot.sachet) || []).filter(a => { const t = ' ' + words(a.title) + ' '; return names.some(n => t.includes(' ' + n + ' ')); }).slice(0, 6);
  const quakes = isFinite(place.la) ? ((snapshot && snapshot.quakes) || []).map(q => Object.assign({ km: Math.round(km(place.la, place.lo, q.la, q.lo)) }, q)).filter(q => q.km <= (q.mag >= 6 ? 600 : 300)).sort((a, b) => a.km - b.km).slice(0, 3) : [];
  return { sachet, quakes };
}

/* RoamWise road/temple advisories (data/conditions.json) that mention the place and are still current. */
export function roadsFor(conditions, place, today){
  const text = ' ' + [place.name, place.district, place.state].map(words).join(' ') + ' ', day = today || new Date().toISOString().slice(0, 10);
  return ((conditions && conditions.advisories) || []).filter(a => (!a.until || a.until >= day) && (!a.from || a.from <= day) && (a.match || []).some(w => w && w.length >= 4 && text.includes(' ' + words(w) + ' ')))
    .slice(0, 5).map(a => ({ kind: a.kind, title: a.title, detail: a.detail, until: a.until, official: !!a.official, source: a.source, sourceUrl: a.sourceUrl }));
}

/* TomTom Traffic Incidents v5 -> short list. */
export function trafficSummary(tt){
  const CAT = { 1: 'Accident', 6: 'Jam', 7: 'Lane closed', 8: 'Road closed', 9: 'Road works', 14: 'Broken-down vehicle', 11: 'Flooding', 3: 'Dangerous conditions', 10: 'Wind', 4: 'Rain', 5: 'Ice', 2: 'Fog' };
  return ((tt && tt.incidents) || []).slice(0, 8).map(i => { const p = i.properties || {}; return { kind: CAT[p.iconCategory] || 'Incident', what: ((p.events || [])[0] || {}).description || '', from: p.from || '', to: p.to || '', road: (p.roadNumbers || []).join(', '), delayMin: p.delay ? Math.round(p.delay / 60) : 0 }; });
}

/* ---------- TomTom routing and nearby essentials ---------- */
export function routeSummary(r){
  const s = r && r.routes && r.routes[0] && r.routes[0].summary;
  if(!s) throw new Error('no_route');
  const min = x => (isFinite(x) ? Math.round(x / 60) : null);
  return { km: Math.round(s.lengthInMeters / 100) / 10, minutes: min(s.travelTimeInSeconds), delayMin: min(s.trafficDelayInSeconds) || 0, noTrafficMin: min(s.noTrafficTravelTimeInSeconds), arrival: s.arrivalTime || null };
}

/* TomTom category ids: petrol station 7311, hospital/polyclinic 7321, pharmacy 7326, ATM (cash dispenser) 7397.
   Results are grouped by the classification code TomTom returns, so a mislabelled id cannot mis-file a place. */
export const ESSENTIAL_CATEGORIES = '7311,7321,7326,7397';
const GROUP = { PETROL_STATION: 'fuel', HOSPITAL_POLYCLINIC: 'hospital', PHARMACY: 'pharmacy', CASH_DISPENSER: 'atm', ATM: 'atm', BANK: 'atm' };
export function nearbySummary(res, lat, lon){
  const out = { fuel: [], atm: [], hospital: [], pharmacy: [] };
  for(const r of (res && res.results) || []){
    const poi = r.poi || {}, code = String(((poi.classifications || [])[0] || {}).code || '').toUpperCase(), g = GROUP[code];
    if(!g || out[g].length >= 3 || !r.position) continue;
    out[g].push({ name: String(poi.name || '').slice(0, 80), km: Math.round(km(lat, lon, r.position.lat, r.position.lon) * 10) / 10, address: String((r.address && r.address.freeformAddress) || '').slice(0, 120), phone: String(poi.phone || '').slice(0, 30) });
  }
  Object.keys(out).forEach(k => out[k].sort((a, b) => a.km - b.km));
  return out;
}
