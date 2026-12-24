const API_URL = '/api/donations';
const $ = id => document.getElementById(id);
const form = $('donationForm');
let donations = [];

function showDonate() { $('donate-form').scrollIntoView({ behavior: 'smooth' }); }
function scrollToFood() { $('donations').scrollIntoView({ behavior: 'smooth' }); }

async function request(url, options) {
  const response = await fetch(url, options);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

function element(tag, text, className = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className;
  return node;
}

function render() {
  const query = $('search').value.trim().toLowerCase();
  const matches = donations.filter(food =>
    [food.name, food.location, food.donor].join(' ').toLowerCase().includes(query));
  $('foodList').replaceChildren(...matches.map(createCard));
  $('emptyMessage').textContent = matches.length ? ''
    : query ? 'No food matches your search.' : 'No food listed right now. Be the first to donate.';
}

function createCard(food) {
  const card = element('div', '', 'food-card');
  if (food.image) {
    const image = element('img', '', 'food-image');
    image.src = food.image;
    image.alt = food.name;
    card.append(image);
  }
  card.append(
    element('h3', '🍱 ' + food.name),
    element('p', 'Quantity: ' + food.quantity + ' packets'),
    element('p', 'Location: ' + food.location),
    element('p', 'Donor: ' + food.donor),
    element('p', 'Expiry: ' + food.expiry),
    element('span', food.status || 'Available')
  );
  if (food.removable) {
    const button = element('button', 'Remove listing', 'remove-button');
    button.onclick = () => removeDonation(food);
    card.append(button);
  }
  return card;
}

async function removeDonation(food) {
  const pin = prompt(`Enter the PIN you set for "${food.name}" to remove it:`);
  if (!pin) return;
  try {
    await request(`${API_URL}/${food.id}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: pin.trim() })
    });
    donations = donations.filter(item => item.id !== food.id);
    render();
    alert('Listing removed.');
  } catch (error) {
    alert(error.message);
  }
}

const readImage = file => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(new Error('Could not read the photo.'));
  reader.readAsDataURL(file);
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  const file = $('foodImage').files[0];
  if (file && file.size > 2 * 1024 * 1024) return alert('Please choose a photo smaller than 2 MB.');
  const button = form.querySelector('button');
  button.disabled = true; // stops double submissions
  try {
    const donation = {
      name: $('foodName').value,
      quantity: Number($('quantity').value),
      location: $('location').value,
      donor: $('donor').value,
      expiry: $('expiry').value,
      pin: $('pin').value,
      image: file ? await readImage(file) : ''
    };
    const saved = await request(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(donation)
    });
    donations.push(saved);
    form.reset();
    render();
    alert('Food donated successfully! Remember your PIN to remove it later. ❤️');
  } catch (error) {
    alert('Could not save the donation. ' + error.message);
  } finally {
    button.disabled = false;
  }
});

$('search').addEventListener('input', render);

request(API_URL)
  .then(list => { donations = list; render(); })
  .catch(() => { $('emptyMessage').textContent = 'Could not load food. Run npm start and open http://localhost:3000'; });
