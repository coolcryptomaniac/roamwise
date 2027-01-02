/* Public creator invitation channels are anonymous routing hints only, never verification. */
(function (root) {
  'use strict';
  var channels = ['peer','instagram','youtube','linkedin','whatsapp','property','community'];
  function channel(value) { return channels.includes(value) ? value : 'direct'; }
  function fromSearch(search) { return channel(new URLSearchParams(search || '').get('invite_channel')); }
  function invite(value) {
    var url = new URL('https://roamwise.co.in/creators/');
    var c = channel(value);
    if (c !== 'direct') url.searchParams.set('invite_channel', c);
    url.hash = 'apply';
    return url.href;
  }
  var api = { channel: channel, fromSearch: fromSearch, invite: invite };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!root || !root.document) return;
  root.RWCreatorGrowth = api;
  var d = root.document, select = d.getElementById('cpInviteChannel'), input = d.getElementById('cpInviteLink');
  var button = d.getElementById('cpInviteCopy'), status = d.getElementById('cpInviteStatus');
  if (!select || !input || !button || !status) return;
  function paint() { input.value = invite(select.value); status.textContent = ''; }
  select.addEventListener('change', paint);
  button.addEventListener('click', async function () {
    try {
      await root.navigator.clipboard.writeText(input.value);
      status.textContent = 'Invitation link copied.';
    } catch (_) {
      input.focus(); input.select();
      status.textContent = 'Copy the selected link.';
    }
  });
  paint();
})(typeof window !== 'undefined' ? window : null);
