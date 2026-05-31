const app = document.querySelector("#app");

const state = {
  view: "home",
  user: null,
  profile: null,
  role: "adopter",
  authError: "",
  dogs: [],
  dogIndex: 0,
  selectedDog: null,
  favorites: [],
  applications: [],
  messages: [],
  shelter: null,
  quizStep: 0,
  quiz: {
    living: "Apartment",
    household: "Kids and dogs",
    activity: "Daily walks",
    experience: "Some dog experience",
  },
};

const quizSteps = [
  ["living", "What's your living situation?", [["Apartment", "🏢"], ["House with yard", "🏡"], ["House, no yard", "🏠"], ["Rural / farm", "🚜"]]],
  ["household", "Who shares your home?", [["Just me", "🙂"], ["Kids", "🧒"], ["Dogs", "🐕"], ["Kids and dogs", "👨‍👩‍👧"]]],
  ["activity", "What's your activity level?", [["Couch cuddler", "🛋️"], ["Daily walks", "🚶"], ["Trail runner", "🏃"], ["Adventurer", "⛰️"]]],
  ["experience", "How much dog experience?", [["First dog", "🌱"], ["Some dog experience", "🐾"], ["Experienced", "🏅"], ["Trainer-level", "⭐"]]],
];

async function api(path, options = {}) {
  const response = await fetch(path, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data;
}

async function loadMe() {
  const data = await api("/api/me");
  state.user = data.user;
  state.profile = data.profile;
  if (data.profile) {
    state.quiz = {
      living: data.profile.living,
      household: data.profile.household,
      activity: data.profile.activity,
      experience: data.profile.experience,
    };
  }
}

async function go(view) {
  state.view = view;
  state.authError = "";
  if (view === "matches") await loadDogs();
  if (view === "favorites") await loadFavorites();
  if (view === "applications") await loadApplications();
  if (view === "messages") {
    await loadApplications();
    if (state.applications[0]) await loadMessages(state.applications[0].id);
  }
  if (view === "shelter") await loadShelter();
  render();
}

async function loadDogs() {
  state.dogs = (await api("/api/dogs")).dogs;
}

async function loadFavorites() {
  state.favorites = (await api("/api/favorites")).dogs;
}

async function loadApplications() {
  state.applications = (await api("/api/applications")).applications;
}

async function loadMessages(applicationId) {
  state.messages = (await api(`/api/messages?application_id=${applicationId}`)).messages;
}

async function loadShelter() {
  state.shelter = await api("/api/shelter");
}

function shell(content, tab = "") {
  return `
    <section class="phone">
      <div class="status"><span>9:41</span><span>▰▰▰ 􀙇 ▬</span></div>
      <div class="screen">${content}</div>
      ${tab ? tabs(tab) : ""}
    </section>
  `;
}

function headerBar(title, right = "<span></span>") {
  return `<header class="top"><button class="icon" data-back>‹</button><h1>${title}</h1>${right}</header>`;
}

function tabs(active) {
  const items = [["matches", "♣", "Matches"], ["favorites", "♥", "Favorites"], ["applications", "▣", "Status"], ["messages", "♡", "Messages"], ["profile", "♙", "Profile"]];
  return `<nav class="tabs">${items.map(([key, icon, label]) => `<button class="tab ${active === key ? "active" : ""}" data-tab="${key}"><b>${icon}</b><span>${label}</span></button>`).join("")}</nav>`;
}

function render() {
  const views = { home, login: loginView, quiz, matches, dogProfile, favorites, applications, messages, profile, shelter };
  app.innerHTML = views[state.view]();
  bind();
}

function home() {
  return shell(`
    <div class="brand"><div class="mark"></div><span>Bonded</span></div>
    <h1 class="headline">Find the dog you're <em>meant to meet.</em></h1>
    <div class="hero"></div>
    <div class="actions">
      <button class="primary" data-login="adopter">Adopter login</button>
      <button class="dark" data-shelter-demo>Open shelter dashboard</button>
      <p class="hint">Demo: reese@example.com / bonded-demo · shelter@example.org / bonded-demo</p>
    </div>
  `);
}

function loginView() {
  const isShelter = state.role === "shelter";
  return shell(`
    ${headerBar(isShelter ? "Shelter login" : "Adopter login")}
    <div class="card">
      <h2>${isShelter ? "Shelter workspace" : "Welcome back"}</h2>
      <p>${isShelter ? "Manage dogs, applications, and dogs needing attention." : "Open your matches, favorites, applications, and messages."}</p>
      <label>Email<input id="email" value="${isShelter ? "shelter@example.org" : "reese@example.com"}"></label>
      <label>Password<input id="password" type="password" value="bonded-demo"></label>
      <div class="seg">
        <button class="${!isShelter ? "active" : ""}" data-role="adopter">Adopter</button>
        <button class="${isShelter ? "active" : ""}" data-role="shelter">Shelter</button>
      </div>
      ${state.authError ? `<p class="error">${state.authError}</p>` : ""}
    </div>
    <div class="actions">
      <button class="primary" data-submit-login>${isShelter ? "Open shelter dashboard" : "Open matches"}</button>
    </div>
  `);
}

function quiz() {
  const [key, title, options] = quizSteps[state.quizStep];
  return shell(`
    ${headerBar("Lifestyle quiz")}
    <h1 class="headline">${title}</h1>
    <div class="grid">
      ${options.map(([label, icon]) => `<button class="card ${state.quiz[key] === label ? "selected" : ""}" data-quiz="${label}"><h2>${icon}</h2><b>${label}</b></button>`).join("")}
    </div>
    <div class="actions">
      <button class="primary" data-next-quiz>${state.quizStep === quizSteps.length - 1 ? "Save profile" : "Continue"}</button>
    </div>
  `);
}

function matches() {
  const dog = state.dogs[state.dogIndex] || state.dogs[0];
  if (!dog) return shell(`${headerBar("Bonded")}<div class="panel"><h2>No dogs yet</h2></div>`, "matches");
  return shell(`
    <header class="top"><span></span><h1>Bonded</h1><button class="icon" data-refresh>↻</button></header>
    <article class="match" style="background-image:url('${dog.image_url}')">
      <div class="badge">${dog.match}%<small>Match</small></div>
      <div class="match-info">
        <h2>${dog.name}</h2>
        <p>${dog.age} · ${dog.breed}</p>
        <div class="traits"><span>${dog.energy} energy</span><span>${dog.kids ? "Good with kids" : "Adult home"}</span><span>${dog.trained ? "House trained" : "Training needed"}</span></div>
      </div>
      <div class="swipe">
        <button class="round" data-pass>×</button>
        <button class="round gold" data-favorite="${dog.id}">♥</button>
        <button class="round" data-view-dog="${dog.id}">★</button>
      </div>
    </article>
  `, "matches");
}

function dogProfile() {
  const dog = state.selectedDog;
  if (!dog) return shell(`${headerBar("Dog profile")}<p>No dog selected.</p>`, "matches");
  return shell(`
    ${headerBar(dog.name)}
    <div class="scroll">
      <div class="dog-hero" style="background-image:url('${dog.image_url}')"></div>
      <div class="dog-title"><div><h2>${dog.name}</h2><p class="muted">${dog.age} · ${dog.breed}</p></div><span class="pill">${dog.match}% Match</span></div>
      <div class="stats">
        <div class="stat"><b>Energy</b>${dog.energy}</div><div class="stat"><b>Size</b>${dog.size}</div><div class="stat"><b>Kids</b>${dog.kids ? "Yes" : "No"}</div>
        <div class="stat"><b>Dogs</b>${dog.dogs ? "Yes" : "Slow intro"}</div><div class="stat"><b>Training</b>${dog.trained ? "House trained" : "In progress"}</div><div class="stat"><b>Waiting</b>${dog.days_waiting} days</div>
      </div>
      <section class="panel"><h3>About ${dog.name}</h3><p>${dog.about}</p></section>
      <button class="primary" data-apply="${dog.id}">Apply to adopt</button>
      <button class="secondary" data-favorite="${dog.id}">Save favorite</button>
    </div>
  `, "matches");
}

function favorites() {
  return shell(`${headerBar("Favorites")}<div class="scroll">${state.favorites.length ? `<div class="grid">${state.favorites.map(dogCard).join("")}</div>` : `<section class="panel"><h2>No favorites yet</h2><p>Tap the heart on a match.</p></section>`}</div>`, "favorites");
}

function dogCard(dog) {
  return `<button class="dog-card" data-view-dog="${dog.id}"><img src="${dog.image_url}" alt="${dog.name}"><div><h3>${dog.name}</h3><p class="muted">${dog.match}% match</p></div></button>`;
}

function applications() {
  const item = state.applications[0];
  if (!item) return shell(`${headerBar("Application Status")}<section class="panel"><h2>No applications yet</h2><p>Apply from a dog profile to track every adoption step.</p><button class="primary" data-tab="matches">Browse matches</button></section>`, "applications");
  return shell(`
    ${headerBar("Application Status")}
    <div class="scroll">
      <section class="panel status-card"><img class="avatar" src="/assets/${item.dog_image}" alt="${item.dog_name}"><div><span class="pill warn">${item.status}</span><h2>${item.dog_name}</h2><p>Denver Animal Shelter</p></div></section>
      <section class="panel"><h3>Next step</h3><p>${item.next_step}. The shelter will send an update soon.</p><button class="mini-btn" data-tab="messages">Message shelter</button></section>
      <ol class="timeline">
        <li class="done"><span class="node">✓</span><div><h4>Application submitted</h4><p>Received by shelter</p></div></li>
        <li class="current"><span class="node">2</span><div><h4>${item.status}</h4><p>References and home fit are being reviewed.</p></div><small>Now</small></li>
        <li><span class="node">3</span><div><h4>Meet & greet</h4><p>Pending approval</p></div></li>
        <li><span class="node">4</span><div><h4>Decision</h4><p>Pending</p></div></li>
      </ol>
    </div>
  `, "applications");
}

function messages() {
  const item = state.applications[0];
  return shell(`
    ${headerBar("Messages")}
    <div class="scroll">
      ${item ? state.messages.map(msg => `<section class="panel"><span class="pill">${msg.sender}</span><p>${msg.body}</p></section>`).join("") : `<section class="panel"><h2>No messages yet</h2><p>Start an application to message a shelter.</p></section>`}
      ${item ? `<section class="panel"><textarea id="message" rows="3">Hi, I'd love an update on my application.</textarea><button class="primary" data-send="${item.id}">Send</button></section>` : ""}
    </div>
  `, "messages");
}

function profile() {
  const p = state.profile || state.quiz;
  return shell(`
    ${headerBar("Profile")}
    <div class="scroll">
      <section class="panel"><h2>${state.user?.name || "Adopter"}</h2><p>${state.user?.email || ""}</p><div class="grid"><span class="pill">${p.living}</span><span class="pill">${p.household}</span><span class="pill">${p.activity}</span><span class="pill">${p.experience}</span></div></section>
      <button class="secondary" data-edit-quiz>Edit quiz</button>
      <button class="dark" data-logout>Log out</button>
    </div>
  `, "profile");
}

function shelter() {
  const s = state.shelter;
  if (!s) return shell(`${headerBar("Shelter")}<p>Loading...</p>`);
  return shell(`
    <header class="top"><span></span><h1>Shelter</h1><button class="icon" data-logout>↩</button></header>
    <div class="scroll">
      <div class="metrics"><div class="metric"><b>${s.metrics.dogs}</b>Dogs</div><div class="metric"><b>${s.metrics.adopters}</b>Adopters</div><div class="metric"><b>${s.metrics.applications}</b>Applications</div><div class="metric"><b>${s.metrics.adoptions}</b>Adoptions</div></div>
      <section class="panel attention"><h3>Dogs needing attention</h3>${s.attention.map(dog => row(dog, dog.urgent ? "Urgent" : "Review")).join("")}</section>
      <section class="panel"><h3>Application queue</h3>${s.applications.length ? s.applications.map(app => `<div class="row"><img class="mini" src="/assets/${app.dog_image}"><div><b>${app.dog_name}</b><p>${app.adopter_name}</p></div><span class="pill">${app.status}</span></div>`).join("") : `<p>No applications yet.</p>`}</section>
      <section class="panel"><h3>Dog management</h3>${s.dogs.map(dog => row(dog, "Live")).join("")}</section>
      <section class="panel"><h3>Add dog</h3><input id="dogName" value="Maple"><input id="dogBreed" value="Shepherd mix"><textarea id="dogAbout">Sweet dog ready for a loving home.</textarea><button class="primary" data-add-dog>Add dog</button></section>
    </div>
  `);
}

function row(dog, label) {
  return `<div class="row"><img class="mini" src="/assets/${dog.image}" alt="${dog.name}"><div><b>${dog.name}</b><p>${dog.days_waiting} days waiting · ${dog.views} views</p></div><span class="pill ${label === "Urgent" ? "warn" : ""}">${label}</span></div>`;
}

function bind() {
  document.querySelectorAll("[data-login]").forEach(btn => btn.addEventListener("click", async () => {
    state.role = btn.dataset.login;
    await go("login");
  }));

  document.querySelector("[data-shelter-demo]")?.addEventListener("click", async () => {
    await doLogin("shelter", "shelter@example.org", "bonded-demo", "shelter");
  });

  document.querySelectorAll("[data-role]").forEach(btn => btn.addEventListener("click", () => {
    state.role = btn.dataset.role;
    render();
  }));

  document.querySelector("[data-submit-login]")?.addEventListener("click", async () => {
    await doLogin(state.role, document.querySelector("#email").value, document.querySelector("#password").value, state.role === "shelter" ? "shelter" : "matches");
  });

  document.querySelectorAll("[data-tab]").forEach(btn => btn.addEventListener("click", async () => go(btn.dataset.tab)));

  document.querySelectorAll("[data-quiz]").forEach(btn => btn.addEventListener("click", () => {
    state.quiz[quizSteps[state.quizStep][0]] = btn.dataset.quiz;
    render();
  }));

  document.querySelector("[data-next-quiz]")?.addEventListener("click", async () => {
    if (state.quizStep < quizSteps.length - 1) {
      state.quizStep += 1;
      render();
      return;
    }
    await api("/api/profile", { method: "PUT", body: JSON.stringify(state.quiz) });
    await loadMe();
    await go("matches");
  });

  document.querySelector("[data-pass]")?.addEventListener("click", () => {
    state.dogIndex = (state.dogIndex + 1) % Math.max(state.dogs.length, 1);
    render();
  });

  document.querySelectorAll("[data-view-dog]").forEach(btn => btn.addEventListener("click", async () => {
    const id = Number(btn.dataset.viewDog);
    state.selectedDog = [...state.dogs, ...state.favorites].find(dog => dog.id === id);
    await go("dogProfile");
  }));

  document.querySelectorAll("[data-favorite]").forEach(btn => btn.addEventListener("click", async () => {
    await api("/api/favorites", { method: "POST", body: JSON.stringify({ dog_id: Number(btn.dataset.favorite) }) });
    await go("favorites");
  }));

  document.querySelector("[data-apply]")?.addEventListener("click", async () => {
    await api("/api/applications", { method: "POST", body: JSON.stringify({ dog_id: Number(document.querySelector("[data-apply]").dataset.apply) }) });
    await go("applications");
  });

  document.querySelector("[data-send]")?.addEventListener("click", async () => {
    await api("/api/messages", { method: "POST", body: JSON.stringify({ application_id: Number(document.querySelector("[data-send]").dataset.send), body: document.querySelector("#message").value }) });
    await go("messages");
  });

  document.querySelector("[data-add-dog]")?.addEventListener("click", async () => {
    await api("/api/dogs", { method: "POST", body: JSON.stringify({ name: document.querySelector("#dogName").value, breed: document.querySelector("#dogBreed").value, about: document.querySelector("#dogAbout").value }) });
    await go("shelter");
  });

  document.querySelector("[data-edit-quiz]")?.addEventListener("click", async () => {
    state.quizStep = 0;
    await go("quiz");
  });

  document.querySelector("[data-refresh]")?.addEventListener("click", async () => go("matches"));
  document.querySelector("[data-logout]")?.addEventListener("click", async () => {
    await api("/api/logout", { method: "POST", body: "{}" });
    state.user = null;
    await go("home");
  });

  document.querySelector("[data-back]")?.addEventListener("click", async () => {
    if (state.view === "quiz" && state.quizStep > 0) {
      state.quizStep -= 1;
      render();
      return;
    }
    await go(state.user?.role === "shelter" ? "shelter" : state.user ? "matches" : "home");
  });
}

async function doLogin(role, email, password, next) {
  try {
    await api("/api/login", { method: "POST", body: JSON.stringify({ role, email, password }) });
    await loadMe();
    await go(next);
  } catch (error) {
    state.authError = error.message;
    await go("login");
  }
}

async function boot() {
  await loadMe();
  if (state.user?.role === "shelter") await go("shelter");
  else if (state.user) await go("matches");
  else render();
}

boot();
