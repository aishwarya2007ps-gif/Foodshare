const listEl = document.getElementById('donations-list') || document.querySelector('[data-donations]');
const searchEl = document.getElementById('search-input') || document.querySelector('input[type="search"]');

let donations = [];

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&',
    '<': '<',
    '>': '>',
    '"': '"',
    "'": ''',
  }[ch]));
}

async function claimDonation(food) {
  const maxPackets = Number(food.quantity || 0);
  if (food.status !== 'Available' || maxPackets <= 0) return;

  const receiverName = (prompt('Enter your name to claim this food:') || '').trim();
  if (!receiverName) return;

  const rawPackets = prompt(`How many packets do you want to claim? (1-${maxPackets})`, '1');
  if (rawPackets === null) return;

  const packets = Number(rawPackets);
  if (!Number.isInteger(packets) || packets < 1 || packets > maxPackets) {
    alert(`Please enter a whole number between 1 and ${maxPackets}.`);
    return;
  }

  const res = await fetch(`/api/donations/${encodeURIComponent(food.id)}/claim`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ receiverName, packets }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    alert(data.error || 'Could not claim this donation.');
    return;
  }

  await loadDonations();
}

async function removeDonation(food) {
  const pin = (prompt('Enter the 4-8 digit PIN to remove this listing:') || '').trim();
  if (!pin) return;

  const res = await fetch(`/api/donations/${encodeURIComponent(food.id)}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    alert(data.error || 'Could not remove listing.');
    return;
  }

  await loadDonations();
}

function renderDonations() {
  if (!listEl) return;
  const q = (searchEl?.value || '').trim().toLowerCase();
  const filtered = donations.filter(d =>
    !q || [d.name, d.location, d.donor].some(v => String(v || '').toLowerCase().includes(q))
  );

  listEl.innerHTML = '';
  if (!filtered.length) {
    listEl.innerHTML = '<p>No matching food donations right now.</p>';
    return;
  }

  for (const food of filtered) {
    const card = document.createElement('article');
    card.className = 'donation-card';

    const canClaim = food.status === 'Available' && Number(food.quantity || 0) > 0;
    const claimsText = Array.isArray(food.claims) && food.claims.length
      ? `<p>Claimed by: ${food.claims.map(c => `${escapeHtml(c.receiverName)} (${c.packets})`).join(', ')}</p>`
      : '';

    card.innerHTML = `
      ${food.image ? `<img src="${food.image}" alt="${escapeHtml(food.name)}">` : ''}
      <h3>🍱 ${escapeHtml(food.name)}</h3>
      <p>Quantity: ${Number(food.quantity || 0)} packets</p>
      <p>Location: ${escapeHtml(food.location)}</p>
      <p>Donor: ${escapeHtml(food.donor)}</p>
      <p>Expiry: ${escapeHtml(food.expiry)}</p>
      ${claimsText}
      <span class="status">${escapeHtml(food.status || 'Available')}</span>
    `;

    const actions = document.createElement('div');
    actions.className = 'card-actions';

    const claimBtn = document.createElement('button');
    claimBtn.type = 'button';
    claimBtn.textContent = canClaim ? 'Claim food' : 'Claimed';
    claimBtn.disabled = !canClaim;
    claimBtn.addEventListener('click', () => claimDonation(food));
    actions.appendChild(claimBtn);

    if (food.removable) {
      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.textContent = 'Remove listing';
      removeBtn.addEventListener('click', () => removeDonation(food));
      actions.appendChild(removeBtn);
    }

    card.appendChild(actions);
    listEl.appendChild(card);
  }
}

async function loadDonations() {
  const res = await fetch('/api/donations');
  if (!res.ok) return;
  donations = await res.json();
  renderDonations();
}

searchEl?.addEventListener('input', renderDonations);
loadDonations();
