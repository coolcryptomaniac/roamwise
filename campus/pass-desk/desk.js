/* Campus pass desk page. Admin-only: every read and write below is refused by firestore.rules without an admins/{uid} doc. */
'use strict';
(function () {
  // Public Firebase client identifiers, the same as nmims/pass-issuer; no secrets.
  const config = { apiKey: 'AIzaSyDlrtpzpOb1VEmVSd9tHmu7OpmvwWosYsU', authDomain: 'roamwisepro.firebaseapp.com', projectId: 'roamwisepro', appId: '1:299014744987:web:d5c316743e6d7a10904f3e' };
  const $ = id => document.getElementById(id), C = window.RWCampusPass, U = window.RWNMIMSPass;
  let db, uid = '', list = null, busy = false, made = true;
  const say = s => { $('msg').textContent = s || ''; if (s) $('msg').scrollIntoView({ block: 'center' }); };
  const pool = () => db.collection('partnerships').doc(C.CAMPAIGN);
  const mine = () => db.collection('partnerClaims').where('partnership', '==', C.CAMPAIGN);
  const qr = url => { const q = qrcode(0, 'M'); q.addData(url); q.make(); return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); };
  function buttons() { $('gen').disabled = busy || made; for (const b of ['save', 'stu', 'org']) $(b).disabled = !list; }
  async function run(fn) { if (busy || !uid) return; busy = true; buttons(); say(''); try { await fn(); } catch (e) { say((e && e.message) || 'That did not work. Nothing was changed.'); } finally { busy = false; buttons(); } }
  async function refresh() {
    const q = await mine().get(); let used = 0; q.forEach(d => { if (d.data().proRedeemed === true) used++; });
    made = q.size > 0 || (await pool().get()).exists;
    $('status').textContent = made ? q.size + ' passes made, ' + used + ' redeemed.' : 'No passes made yet.';
  }
  async function generate() {
    if (prompt('This creates 100 live lifetime Pro passes. Do it only after the MOU is signed. Type GENERATE KGP27 to confirm:') !== 'GENERATE KGP27') return;
    if ((await pool().get()).exists || !(await mine().limit(1).get()).empty) throw new Error('Passes already exist. Nothing was created.');
    const fresh = C.batch(n => crypto.getRandomValues(new Uint8Array(n)));
    const exp = firebase.firestore.Timestamp.fromDate(new Date(C.EXPIRES)), at = firebase.firestore.FieldValue.serverTimestamp();
    const hash = await U.commitment(fresh.map(c => c.code), crypto.subtle);
    const b = db.batch(); // 101 writes, one batch: all of them are saved or none is
    for (const c of fresh) b.set(db.collection('partnerClaims').doc(c.code), { bearer: true, role: c.role, serial: c.serial, partnership: C.CAMPAIGN, code: c.code, proRedeemed: false, status: 'issued', issuedBy: uid, issuedAt: at, expiresAt: exp });
    b.set(pool(), { issuanceEnabled: false, cap: C.CAP, claimed: C.CAP, studentCap: C.SPLIT.student, studentClaimed: C.SPLIT.student, organiserCap: C.SPLIT.organiser, organiserClaimed: C.SPLIT.organiser, couponCount: C.CAP, couponBatchAt: at, couponExpiresAt: exp, couponCommitment: hash });
    await b.commit(); list = fresh; save(); await refresh(); say('100 passes are live. The CSV has been downloaded: keep it safe.');
  }
  function save() { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([C.toCsv(list)], { type: 'text/csv' })); a.download = 'roamwise-kgp27-passes.csv'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 8000); }
  function cards(role) { const url = URL.createObjectURL(new Blob([C.cardsHtml(list.filter(c => c.role === role), qr)], { type: 'text/html' })); window.open(url, '_blank'); setTimeout(() => URL.revokeObjectURL(url), 60000); }
  async function who() {
    const rows = []; (await mine().get()).forEach(d => { const x = d.data(); if (x.proRedeemed === true) rows.push((x.role === 'organiser' ? 'Team' : 'Student') + ' ' + x.serial + ', ' + new Date(x.redeemedAt).toLocaleString('en-IN')); });
    $('red').hidden = false; $('red').textContent = rows.length ? rows.join('\n') : 'No pass redeemed yet.';
  }
  async function revoke() {
    const code = $('rev').value.trim().toUpperCase(); if (!C.CODE_RE.test(code)) throw new Error('That is not a campus pass code.');
    const ref = db.collection('partnerClaims').doc(code), s = await ref.get();
    if (!s.exists) throw new Error('Pass not found.'); if (s.data().proRedeemed === true) throw new Error('This pass was already redeemed, so it cannot be cancelled here.');
    if (!confirm('Cancel ' + code + '? It stops working at once.')) return;
    await ref.update({ expiresAt: firebase.firestore.Timestamp.fromMillis(Date.now() - 1000), status: 'revoked' }); say('Pass cancelled.');
  }
  $('gen').onclick = () => run(generate); $('who').onclick = () => run(who); $('revoke').onclick = () => run(revoke);
  $('save').onclick = save; $('stu').onclick = () => cards('student'); $('org').onclick = () => cards('organiser');
  $('csv').onchange = e => run(async () => { const f = e.target.files[0]; if (!f) return; list = C.fromCsv(await f.text()); say(list.length + ' passes loaded.'); });
  try {
    firebase.initializeApp(config); db = firebase.firestore();
    firebase.auth().onAuthStateChanged(async p => {
      uid = ''; $('desk').hidden = true;
      if (!p) { $('access').textContent = 'Sign in at roamwise.co.in first, then open this page again.'; return; }
      try { if (!(await db.collection('admins').doc(p.uid).get()).exists) throw new Error(); uid = p.uid; $('access').textContent = 'Signed in as admin.'; $('desk').hidden = false; await refresh(); buttons(); }
      catch (_) { $('access').textContent = 'This account is not a RoamWise admin, or the check could not be completed.'; }
    });
  } catch (_) { $('access').textContent = 'Could not reach the sign-in service. Try again shortly.'; }
})();
