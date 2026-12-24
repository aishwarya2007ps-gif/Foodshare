    // FoodShare frontend to backend connection
// Same address as the page when server.js serves it; otherwise (Live Server, file) use port 3000.
const API_URL = window.location.port === "3000" || !["localhost", "127.0.0.1", ""].includes(window.location.hostname)
    ? "/api/donations"
    : "http://localhost:3000/api/donations";

function showDonate() {
    document.getElementById("donate-form").scrollIntoView({ behavior: "smooth" });
}

function scrollToFood() {
    document.getElementById("donations").scrollIntoView({ behavior: "smooth" });
}

function searchFood() {
    const term = document.getElementById("search").value.trim().toLowerCase();
    const cards = [...document.querySelectorAll(".food-card")];
    let shown = 0;
    cards.forEach(card => {
        const match = card.textContent.toLowerCase().includes(term);
        card.style.display = match ? "" : "none";
        if (match) shown++;
    });
    document.getElementById("listMessage").textContent =
        shown ? "" : cards.length ? "No food matches your search." : "No food listed right now. Be the first to donate.";
}

const donationForm = document.getElementById("donationForm");
const foodList = document.getElementById("foodList");
const loadedDonationIds = new Set();

function displayDonation(food) {
    if (food.id && loadedDonationIds.has(food.id)) return;
    if (food.id) loadedDonationIds.add(food.id);

    const card = document.createElement("div");
    card.className = "food-card";

    if (food.image) {
        const image = document.createElement("img");
        image.src = food.image;
        image.alt = food.name;
        image.className = "food-image";
        card.appendChild(image);
    }

    const title = document.createElement("h3");
    title.textContent = "🍱 " + food.name;

    const quantity = document.createElement("p");
    quantity.textContent = "Quantity: " + food.quantity + " packets";

    const location = document.createElement("p");
    location.textContent = "Location: " + food.location;

    const donor = document.createElement("p");
    donor.textContent = "Donor: " + food.donor;

    const expiry = document.createElement("p");
    expiry.textContent = "Expiry: " + food.expiry;

    const status = document.createElement("p");
    status.textContent = food.status || "Available";
    status.style.color = "green";

    card.append(title, quantity, location, donor, expiry, status);
    if (food.phone) {
        const call = document.createElement("a");
        call.href = "tel:+91" + food.phone;
        call.textContent = "Call " + food.phone + " to collect";
        card.appendChild(call);
    }
    foodList.prepend(card);
}

async function loadDonations() {
    try {
        const response = await fetch(API_URL);
        if (!response.ok) {
            throw new Error("The server returned " + response.status);
        }

        const donations = await response.json();
        donations.forEach(displayDonation);
        searchFood();
    } catch (error) {
        console.error("Could not load donations:", error);
        document.getElementById("listMessage").textContent =
            "Donations could not be loaded. Please refresh in a moment.";
    }
}

loadDonations();

donationForm.addEventListener("submit", async function (event) {
    event.preventDefault();

    const imageFile = document.getElementById("foodImage").files[0];

    if (imageFile && !imageFile.type.startsWith("image/")) {
        alert("Please select an image file.");
        return;
    }

    if (imageFile && imageFile.size > 2 * 1024 * 1024) {
        alert("Please choose an image smaller than 2 MB.");
        return;
    }

    const expiryDate = document.getElementById("expiry").value;
    const now = new Date();

    const today =
        now.getFullYear() +
        "-" +
        String(now.getMonth() + 1).padStart(2, "0") +
        "-" +
        String(now.getDate()).padStart(2, "0");

    if (!expiryDate || expiryDate <= today) {
        alert("Please select an expiry date after today.");
        return;
    }

    const button = donationForm.querySelector("button");
    const done = () => { button.disabled = false; button.textContent = "Submit Donation"; };
    button.disabled = true;          // stops double submissions
    button.textContent = "Submitting…";

    const saveDonation = async (image = "") => {
        const donation = {
            name: document.getElementById("foodName").value.trim(),
            quantity: Number(document.getElementById("quantity").value),
            location: document.getElementById("location").value.trim(),
            donor: document.getElementById("donor").value.trim(),
            phone: document.getElementById("phone").value.trim(),
            expiry: expiryDate,
            image
        };

        try {
            const response = await fetch(API_URL, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(donation)
            });

            const result = await response.json();

            if (!response.ok) {
                throw new Error(result.error || "Could not save donation.");
            }

            displayDonation(result);
            document.getElementById("search").value = "";
            searchFood();
            donationForm.reset();
            alert("Food donated successfully! ❤️");
        } catch (error) {
            console.error("Could not save donation:", error);
            alert(
                "Could not save the donation. " + error.message
            );
        } finally {
            done();
        }
    };

    if (imageFile) {
        const reader = new FileReader();

        reader.onload = () => saveDonation(reader.result);
        reader.onerror = () => { done(); alert("Unable to read the image."); };
        reader.readAsDataURL(imageFile);
    } else {
        await saveDonation();
    }
});