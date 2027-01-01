
/* F0AX — client application
   Configure SUPABASE_URL and SUPABASE_KEY below.
   Never put a Supabase service_role key in browser code.
*/

const SUPABASE_URL = "https://rlhberrplqrhkmhkodhm.supabase.co";
const SUPABASE_KEY = "sb_publishable_6rycYVFmnLVLMhmWcI4mpA_hhvPndMR";
const DEFAULT_OWNER_USERNAME = "flower_r4sr0";

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const app = document.getElementById("app");
const nav = document.getElementById("navigation");
const messageBox = document.getElementById("message");

let currentUser = null;
let profile = null;
let privateProfile = null;
let isOwner = false;
let ownedAccountIds = new Set();
let routeToken = 0;
let editingLinkId = null;
let savingLink = false;

const $ = id => document.getElementById(id);

const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
}[c]));

function notify(message, error = false) {
  messageBox.textContent = message;
  messageBox.classList.toggle("error", error);
  messageBox.style.display = "block";
}

function clearNotice() {
  messageBox.textContent = "";
  messageBox.style.display = "none";
  messageBox.classList.remove("error");
}

function title(value) {
  document.title = `${value} — F0AX`;
}

function route() {
  return location.pathname.replace(/\/+$/, "") || "/";
}

function navigate(path) {
  history.pushState({}, "", path);
  render();
  window.scrollTo(0, 0);
}

function urlFor(path) {
  return path;
}

document.addEventListener("click", event => {
  const anchor = event.target.closest("a[data-link]");
  if (!anchor) return;

  const target = new URL(anchor.href, location.origin);
  if (target.origin !== location.origin) return;

  event.preventDefault();
  navigate(target.pathname + target.search + target.hash);
});

function navRender() {
  if (!currentUser) {
    nav.innerHTML = `
      <a href="/" data-link>Home</a>
      <a href="/login/signin" data-link>Sign in</a>
      <a href="/login/signup" data-link>Sign up</a>`;
    return;
  }

  nav.innerHTML = `
    <a href="/account" data-link>Account</a>
    <a href="/account/editor" data-link>Profile editor</a>
    <a href="/login/auth" data-link>Services</a>
    ${isOwner ? '<a href="/admin" data-link>Admin Panel</a>' : ""}
    <a href="#" id="signoutLink">Sign out</a>`;

  $("signoutLink")?.addEventListener("click", async event => {
    event.preventDefault();

    const { error } = await db.auth.signOut();
    if (error) return notify(error.message, true);

    currentUser = null;
    profile = null;
    privateProfile = null;
    navigate("/");
  });
}

async function loadProfile(userId = currentUser?.id) {
  if (!userId) return null;

  const { data, error } = await db
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

async function ensureOwnProfile() {
  if (!currentUser) return;

  profile = await loadProfile();

  if (!profile) {
    const meta = currentUser.user_metadata || {};

    const base = (
      meta.user_name ||
      meta.preferred_username ||
      currentUser.email?.split("@")[0] ||
      "user"
    )
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, "")
      .slice(0, 20) || "user";

    const username = `${base}_${currentUser.id.slice(0, 5)}`;

    const { data, error } = await db
      .from("profiles")
      .insert({
        id: currentUser.id,
        username,
        display_name: meta.full_name || meta.name || "",
        services: {}
      })
      .select("*")
      .single();

    if (error) throw error;
    profile = data;
  }

  const { data: privateData, error: privateError } = await db
    .from("profile_private")
    .select("*")
    .eq("user_id", currentUser.id)
    .maybeSingle();

  if (privateError) throw privateError;
  privateProfile = privateData;

  if (!privateProfile) {
    const { data, error } = await db
      .from("profile_private")
      .insert({
        user_id: currentUser.id,
        gender: "",
        sexuality: ""
      })
      .select("*")
      .single();

    if (error) throw error;
    privateProfile = data;
  }

  isOwner = profile.username === DEFAULT_OWNER_USERNAME;
  ownedAccountIds = new Set();

  if (isOwner) {
    const { data, error } = await db
      .from("account_ownership")
      .select("target_user_id");

    if (error) throw error;

    (data || []).forEach(row => {
      ownedAccountIds.add(row.target_user_id);
    });

    ownedAccountIds.add(currentUser.id);
  }
}

function homePage() {
  title("Welcome");

  app.innerHTML = `
    <section class="card hero" style="text-align:center;padding:48px 20px">
      <div class="logo" style="font-size:54px">F0<span>AX</span></div>
      <p>F0 Account eXchange</p>
      <h1>One identity. Every project.</h1>
      <p>One account for your connected services and F0 projects.</p>
      <button class="btn primary" onclick="navigate('/login/signup')">Create account</button>
      <button class="btn" onclick="navigate('/login/signin')">Sign in</button>
    </section>`;
}

function authPage(mode) {
  const signup = mode === "signup";
  title(signup ? "Sign up" : "Sign in");

  app.innerHTML = `
    <section class="card" style="max-width:430px;margin:0 auto">
      <h1>${signup ? "Create your account" : "Welcome back"}</h1>
      <p>${signup ? "Create your F0AX identity." : "Sign in to your F0AX account."}</p>

      <form id="authForm">
        <label for="email">Email</label>
        <input id="email" type="email" autocomplete="email" required>

        <label for="password">Password</label>
        <input id="password" type="password" minlength="6"
          autocomplete="${signup ? "new-password" : "current-password"}" required>

        ${signup
          ? '<label for="passwordConfirm">Confirm password</label><input id="passwordConfirm" type="password" minlength="6" autocomplete="new-password" required>'
          : ""}

        <button class="btn primary full" type="submit">
          ${signup ? "Create account" : "Sign in"}
        </button>
      </form>

      <div class="divider"></div>
      <p class="small" style="text-align:center">OR CONTINUE WITH</p>

      <button class="btn full" data-provider="google">Continue with Google</button>
      <button class="btn full" data-provider="github">Continue with GitHub</button>
      <button class="btn full" data-provider="discord">Continue with Discord</button>

      <p style="text-align:center">
        ${signup
          ? 'Already registered? <a href="/login/signin" data-link>Sign in</a>'
          : 'Need an account? <a href="/login/signup" data-link>Create one</a>'}
      </p>
    </section>`;

  $("authForm").addEventListener("submit", async event => {
    event.preventDefault();
    clearNotice();

    const email = $("email").value.trim();
    const password = $("password").value;

    try {
      if (signup) {
        if (password !== $("passwordConfirm").value) {
          throw new Error("Passwords do not match.");
        }

        const { data, error } = await db.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: location.origin + "/account"
          }
        });

        if (error) throw error;

        if (!data.session) {
          notify("Account created. Check your email to confirm your address.");
          return;
        }
      } else {
        const { error } = await db.auth.signInWithPassword({
          email,
          password
        });

        if (error) throw error;
      }

      await syncSession();
      navigate("/account");
    } catch (error) {
      notify(error.message || "Authentication failed.", true);
    }
  });

  app.querySelectorAll("[data-provider]").forEach(button => {
    button.addEventListener("click", () => {
      signInWithProvider(button.dataset.provider);
    });
  });
}

async function signInWithProvider(provider) {
  const { error } = await db.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: location.origin + "/account"
    }
  });

  if (error) notify(error.message, true);
}

function accountPage() {
  title("Account");

  const name = profile.display_name || profile.username;
  const pfp = profile.pfp || profile.avatar_url;

  app.innerHTML = `
    <section class="card account-card">
      <div class="account-identity">
        ${pfp
          ? `<img class="avatar account-avatar" src="${esc(pfp)}" alt="">`
          : `<div class="avatar account-avatar avatar-placeholder">${esc(name.slice(0, 1).toUpperCase())}</div>`}

        <div class="account-user">
          <strong>
            ${esc(name)}
            ${ownedAccountIds.has(currentUser.id) ? '<span class="crown">♛</span>' : ""}
          </strong>
          <span>${esc(currentUser.email)}</span>
        </div>

        <button class="btn" id="accountLogout">Log out</button>
      </div>
    </section>

    <section class="card account-nav-card">
      <div class="account-nav-row">
        <a class="account-tab" href="/u/${encodeURIComponent(profile.username)}" data-link>Profile</a>
        <a class="account-tab" href="/account/editor" data-link>Editor</a>
        <a class="account-tab" href="/account/links" data-link>Links</a>
      </div>

      <div class="account-nav-row">
        <a class="account-tab" href="/account/privacy" data-link>Privacy</a>
        <a class="account-tab" href="/login/auth" data-link>Services</a>
        ${isOwner
          ? '<a class="account-tab" href="/admin" data-link>Admin</a>'
          : '<span class="account-tab disabled-tab">Admin</span>'}
      </div>
    </section>`;

  $("accountLogout").addEventListener("click", async () => {
    const { error } = await db.auth.signOut();
    if (error) return notify(error.message, true);

    currentUser = null;
    profile = null;
    privateProfile = null;
    navigate("/");
  });
}

function editorPage() {
  title("Profile editor");

  app.innerHTML = `
    <h1>Profile editor</h1>
    <p>Update your F0AX identity.</p>

    <section class="card">
      <form id="profileForm">
        <label for="pfp">Profile picture URL</label>
        <input id="pfp" type="url"
          placeholder="https://example.com/avatar.png"
          value="${esc(profile.pfp || profile.avatar_url || "")}">

        <label for="displayName">Display name</label>
        <input id="displayName" maxlength="60"
          value="${esc(profile.display_name || "")}">

        <label for="username">Username</label>
        <input id="username" maxlength="30"
          pattern="[A-Za-z0-9_]+" required
          value="${esc(profile.username)}">

        <label for="location">Location</label>
        <input id="location" maxlength="100"
          value="${esc(profile.location || "")}">

        <label for="pronouns">Pronouns</label>
        <input id="pronouns" maxlength="50"
          value="${esc(profile.pronouns || "")}">

        <label for="gender">Gender</label>
        <input id="gender" maxlength="100"
          value="${esc(privateProfile?.gender || "")}">

        <label for="sexuality">Sexuality</label>
        <input id="sexuality" maxlength="100"
          value="${esc(privateProfile?.sexuality || "")}">

        <label for="bio">Bio</label>
        <textarea id="bio" maxlength="500">${esc(profile.bio || "")}</textarea>

        <button class="btn primary" type="submit">Save profile</button>
      </form>

      <p class="small">Gender and sexuality are public by default. Manage visibility in Privacy settings.</p>
    </section>`;

  $("profileForm").addEventListener("submit", async event => {
    event.preventDefault();
    clearNotice();

    const username = $("username").value.trim().toLowerCase();

    if (!/^[a-z0-9_]{2,30}$/.test(username)) {
      return notify(
        "Username must be 2–30 characters and use letters, numbers or underscores.",
        true
      );
    }

    const changes = {
      gender: $("gender").value.trim(),
      sexuality: $("sexuality").value.trim(),
      pfp: $("pfp").value.trim() || null,
      avatar_url: $("pfp").value.trim() || null,
      display_name: $("displayName").value.trim(),
      username,
      location: $("location").value.trim(),
      pronouns: $("pronouns").value.trim(),
      bio: $("bio").value.trim()
    };

    try {
      const { error } = await db
        .from("profiles")
        .update(changes)
        .eq("id", currentUser.id);

      if (error) throw error;

      const { error: privateError } = await db
        .from("profile_private")
        .upsert({
          user_id: currentUser.id,
          gender: $("gender").value.trim(),
          sexuality: $("sexuality").value.trim(),
          updated_at: new Date().toISOString()
        }, {
          onConflict: "user_id"
        });

      if (privateError) throw privateError;

      await ensureOwnProfile();
      navRender();
      notify("Profile saved.");
    } catch (error) {
      notify(error.message || "Could not save profile.", true);
    }
  });
}

async function privacyPage() {
  title("Privacy settings");

  const { error } = await db
    .from("profile_private")
    .select("gender,sexuality")
    .eq("user_id", currentUser.id)
    .maybeSingle();

  if (error) throw error;

  app.innerHTML = `
    <section class="card">
      <h1>Privacy</h1>
      <p>Choose which profile details are visible publicly.</p>

      <label class="checkbox-line">
        <input id="showGender" type="checkbox"
          ${profile.privacy?.gender !== false ? "checked" : ""}>
        Show gender on public profile
      </label>

      <label class="checkbox-line">
        <input id="showSexuality" type="checkbox"
          ${profile.privacy?.sexuality !== false ? "checked" : ""}>
        Show sexuality on public profile
      </label>

      <button class="btn primary" id="savePrivacy">Save privacy settings</button>
    </section>`;

  $("savePrivacy").addEventListener("click", async () => {
    const next = {
      ...(profile.privacy || {}),
      gender: $("showGender").checked,
      sexuality: $("showSexuality").checked
    };

    const { error: saveError } = await db
      .from("profiles")
      .update({ privacy: next })
      .eq("id", currentUser.id);

    if (saveError) return notify(saveError.message, true);

    profile.privacy = next;
    notify("Privacy settings saved.");
  });
}

async function servicesPage() {
  title("Connected services");

  const identities = currentUser.identities || [];
  const connected = new Set(identities.map(identity => identity.provider));
  connected.add("email");

  const providers = [
    ["google", "Google"],
    ["github", "GitHub"],
    ["discord", "Discord"]
  ];

  const visibility = profile.services || {};

  app.innerHTML = `
    <h1>Connected services</h1>
    <p>Connect identity providers to your F0AX account.</p>

    <section class="card">
      <div class="grid">
        ${providers.map(([id, name]) => `
          <div class="item">
            <div class="row">
              <strong>${name}</strong>
              <span class="pill">${connected.has(id) ? "Connected" : "Not connected"}</span>
            </div>
            <button class="btn" data-connect="${id}">
              ${connected.has(id) ? "Reconnect" : "Connect"}
            </button>
          </div>
        `).join("")}

        <div class="item">
          <div class="row">
            <strong>Email</strong>
            <span class="pill">Connected</span>
          </div>
          <p class="small">${esc(currentUser.email)}</p>
        </div>
      </div>
    </section>

    <section class="card">
      <h2>Public visibility</h2>
      <p class="small">Choose which connected providers appear on your public profile. Email is not displayed publicly.</p>

      ${providers.map(([id, name]) => `
        <label class="checkbox-line">
          <input type="checkbox" id="vis-${id}"
            ${connected.has(id) && visibility[id] !== false ? "checked" : ""}
            ${connected.has(id) ? "" : "disabled"}>
          Show ${name} on my public profile
        </label>
      `).join("")}

      <button class="btn primary" id="saveVisibility">Save visibility</button>
    </section>`;

  app.querySelectorAll("[data-connect]").forEach(button => {
    button.addEventListener("click", async () => {
      const provider = button.dataset.connect;

      const { error } = await db.auth.linkIdentity({
        provider,
        options: {
          redirectTo: location.origin + "/login/auth"
        }
      });

      if (error) notify(error.message, true);
    });
  });

  $("saveVisibility").addEventListener("click", async () => {
    const next = { ...(profile.services || {}) };

    providers.forEach(([id]) => {
      next[id] = $("vis-" + id).checked;
    });

    const { error } = await db
      .from("profiles")
      .update({ services: next })
      .eq("id", currentUser.id);

    if (error) return notify(error.message, true);

    profile.services = next;
    notify("Service visibility saved.");
  });
}

/* LINKS PAGE */

async function linksPage() {
  title("Your links");
  editingLinkId = null;
  savingLink = false;

  const { data: links, error } = await db
    .from("links")
    .select("*")
    .eq("user_id", currentUser.id)
    .order("created_at", { ascending: true });

  if (error) throw error;

  app.innerHTML = `
    <h1>Your links</h1>
    <p>Manage links displayed on your profile.</p>

    <section class="card">
      <h2 id="linkFormTitle">Add a link</h2>

      <form id="linkForm">
        <label for="linkIcon">Icon URL (optional)</label>
        <input id="linkIcon" type="url"
          placeholder="https://example.com/icon.png">

        <label for="linkName">Name</label>
        <input id="linkName" required maxlength="60">

        <label for="linkUrl">URL</label>
        <input id="linkUrl" type="url"
          placeholder="https://example.com" required>

        <label for="linkDescription">Description</label>
        <input id="linkDescription" maxlength="160">

        <div class="row" style="justify-content:flex-start">
          <button class="btn primary" id="linkSubmit" type="submit">Add link</button>
          <button class="btn" id="cancelLinkEdit" type="button" hidden>Cancel</button>
        </div>
      </form>
    </section>

    <section class="card">
      <h2>Saved links (${links.length})</h2>

      <div class="grid">
        ${links.map(link => `
          <div class="item">
            ${link.icon
              ? `<img class="link-icon" src="${esc(link.icon)}" alt="">`
              : ""}

            <strong>${esc(link.name)}</strong>
            <p>${esc(link.description || "")}</p>
            <p class="small">${esc(link.url)}</p>

            <div class="row" style="justify-content:flex-start">
              <button class="btn primary" type="button"
                data-edit-link="${esc(link.id)}">
                Edit
              </button>

              <button class="btn danger" type="button"
                data-delete-link="${esc(link.id)}">
                Delete
              </button>
            </div>
          </div>
        `).join("") || `
          <div class="empty">You have not added any links yet.</div>
        `}
      </div>
    </section>`;

  const form = $("linkForm");
  const iconInput = $("linkIcon");
  const nameInput = $("linkName");
  const urlInput = $("linkUrl");
  const descriptionInput = $("linkDescription");
  const submitButton = $("linkSubmit");
  const cancelButton = $("cancelLinkEdit");

  function resetLinkForm() {
    editingLinkId = null;
    form.reset();

    $("linkFormTitle").textContent = "Add a link";
    submitButton.textContent = "Add link";
    cancelButton.hidden = true;
  }

  function beginEditing(link) {
    editingLinkId = link.id;

    iconInput.value = link.icon || "";
    nameInput.value = link.name || "";
    urlInput.value = link.url || "";
    descriptionInput.value = link.description || "";

    $("linkFormTitle").textContent = "Edit link";
    submitButton.textContent = "Save changes";
    cancelButton.hidden = false;

    form.scrollIntoView({
      behavior: "smooth",
      block: "center"
    });

    nameInput.focus();
  }

  cancelButton.addEventListener("click", resetLinkForm);

  form.addEventListener("submit", async event => {
    event.preventDefault();

    if (savingLink) return;

    clearNotice();

    const url = urlInput.value.trim();
    const name = nameInput.value.trim();
    const icon = iconInput.value.trim();
    const description = descriptionInput.value.trim();

    if (!name) {
      return notify("Please enter a link name.", true);
    }

    if (!/^https?:\/\/\S+$/i.test(url)) {
      return notify("Use a valid full http:// or https:// URL.", true);
    }

    if (icon && !/^https?:\/\/\S+$/i.test(icon)) {
      return notify("The icon must use a valid http:// or https:// URL.", true);
    }

    savingLink = true;
    submitButton.disabled = true;

    const values = {
      name,
      url,
      icon: icon || null,
      description
    };

    try {
      let result;

      if (editingLinkId) {
        result = await db
          .from("links")
          .update(values)
          .eq("id", editingLinkId)
          .eq("user_id", currentUser.id);
      } else {
        result = await db
          .from("links")
          .insert({
            user_id: currentUser.id,
            ...values
          });
      }

      if (result.error) throw result.error;

      const wasEditing = Boolean(editingLinkId);
      resetLinkForm();

      await linksPage();
      notify(wasEditing ? "Link updated successfully." : "Link added successfully.");
    } catch (error) {
      notify(error.message || "Could not save the link.", true);
    } finally {
      savingLink = false;

      if ($("linkSubmit")) {
        $("linkSubmit").disabled = false;
      }
    }
  });

  app.querySelectorAll("[data-edit-link]").forEach(button => {
    button.addEventListener("click", () => {
      const link = links.find(item =>
        String(item.id) === button.dataset.editLink
      );

      if (!link) {
        return notify("Could not find that link.", true);
      }

      beginEditing(link);
    });
  });

  app.querySelectorAll("[data-delete-link]").forEach(button => {
    button.addEventListener("click", async () => {
      if (!confirm("Delete this link?")) return;

      const { error } = await db
        .from("links")
        .delete()
        .eq("id", button.dataset.deleteLink)
        .eq("user_id", currentUser.id);

      if (error) return notify(error.message, true);

      await linksPage();
      notify("Link deleted.");
    });
  });
}

/* PUBLIC PROFILE */

async function publicProfile(username) {
  title("@" + username);

  const { data: publicProfileData, error } = await db
    .from("profiles")
    .select("*")
    .eq("username", username)
    .maybeSingle();

  if (error) throw error;

  if (!publicProfileData) {
    app.innerHTML = `
      <section class="card">
        <h1>Profile not found</h1>
        <p>This F0AX username does not exist.</p>
      </section>`;
    return;
  }

  const { data: links, error: linksError } = await db
    .from("links")
    .select("id,name,url,description,icon")
    .eq("user_id", publicProfileData.id)
    .order("created_at", { ascending: true });

  if (linksError) throw linksError;

  const providers = ["google", "github", "discord"];

  const visibleServices = providers.filter(provider =>
    publicProfileData.services?.[provider] !== false
  );

  const owned = isOwner && ownedAccountIds.has(publicProfileData.id);
  const pfp = publicProfileData.pfp || publicProfileData.avatar_url;

  const showGender = publicProfileData.privacy?.gender !== false;
  const showSexuality = publicProfileData.privacy?.sexuality !== false;

  app.innerHTML = `
    <section class="card">
      <div class="row">
        <a class="logo" href="/" data-link>F0<span>AX</span></a>
        <span class="pill">ACCOUNT</span>
      </div>

      <div class="divider"></div>

      <div class="profile-layout">
        <div class="profile-details">
          ${pfp
            ? `<img class="avatar profile-avatar" src="${esc(pfp)}" alt="">`
            : '<div class="avatar profile-avatar"></div>'}

          <h1>
            ${esc(publicProfileData.display_name || publicProfileData.username)}
            ${owned ? '<span class="crown">♛</span>' : ""}
          </h1>

          <p>@${esc(publicProfileData.username)}</p>

          ${publicProfileData.location
            ? `<p><strong>Location</strong><br>${esc(publicProfileData.location)}</p>`
            : ""}

          ${showGender && publicProfileData.gender
            ? `<p><strong>Gender</strong><br>${esc(publicProfileData.gender)}</p>`
            : ""}

          ${showSexuality && publicProfileData.sexuality
            ? `<p><strong>Sexuality</strong><br>${esc(publicProfileData.sexuality)}</p>`
            : ""}

          ${publicProfileData.bio
            ? `<p><strong>Bio</strong><br>${esc(publicProfileData.bio)}</p>`
            : ""}
        </div>

        <aside class="profile-side">
          <h2>Links</h2>

          ${(links || []).map(link => `
            <a class="link-card" href="${esc(link.url)}"
              target="_blank" rel="noopener noreferrer">

              ${link.icon
                ? `<img class="link-icon" src="${esc(link.icon)}" alt="">`
                : ""}

              <span>
                <strong>${esc(link.name)}</strong>
                <br>
                <small>${esc(link.description || "")}</small>
              </span>
            </a>
          `).join("") || '<p class="empty">No public links.</p>'}

          <div class="divider"></div>

          <h2>Services</h2>

          <div class="row">
            ${visibleServices.map(provider => `
              <span class="pill">
                ${provider[0].toUpperCase() + provider.slice(1)}
              </span>
            `).join("") || '<span class="empty">No public services.</span>'}
          </div>
        </aside>
      </div>
    </section>`;
}

/* ADMIN PANEL */

async function adminPage() {
  if (!isOwner) {
    app.innerHTML = `
      <section class="card">
        <h1>Access denied</h1>
        <p>The F0AX Admin Panel is only available to the configured owner.</p>
      </section>`;

    title("Access denied");
    return;
  }

  title("Admin Panel");

  const { data: accounts, error } = await db
    .from("profiles")
    .select("id,username,display_name,avatar_url,pfp")
    .order("username");

  if (error) throw error;

  const { data: services, error: servicesError } = await db
    .from("services")
    .select("*")
    .order("name");

  if (servicesError) throw servicesError;

  app.innerHTML = `
    <h1>Admin Panel</h1>
    <p>Manage accounts marked as yours and the service directory.</p>

    <section class="card">
      <h2>Accounts</h2>
      <p class="small">Accounts marked as yours display a crown beside their name. This is an ownership marker, not a badge.</p>

      <input id="accountSearch" placeholder="Search usernames or display names">
      <div id="accountList" class="grid"></div>
    </section>

    <section class="card">
      <h2>Service directory</h2>

      <form id="serviceForm">
        <label for="serviceName">Service name</label>
        <input id="serviceName" required>

        <label for="serviceSlug">Slug (e.g. youtube)</label>
        <input id="serviceSlug" required pattern="[a-z0-9-]+">

        <label for="serviceDescription">Description</label>
        <input id="serviceDescription">

        <label for="serviceWebsite">Website URL</label>
        <input id="serviceWebsite" type="url" placeholder="https://">

        <button class="btn primary" type="submit">Add service</button>
      </form>

      <div class="grid">
        ${(services || []).map(service => `
          <div class="item">
            <div class="row">
              <strong>${esc(service.name)}</strong>
              <span class="pill">${service.enabled ? "Enabled" : "Disabled"}</span>
            </div>

            <p>${esc(service.description || "")}</p>

            <button class="btn" data-toggle-service="${esc(service.id)}"
              data-enabled="${service.enabled}">
              ${service.enabled ? "Disable" : "Enable"}
            </button>

            <button class="btn danger" data-remove-service="${esc(service.id)}">
              Delete
            </button>
          </div>
        `).join("") || '<div class="empty">No services defined.</div>'}
      </div>
    </section>`;

  const renderAccounts = () => {
    const q = $("accountSearch").value.trim().toLowerCase();

    const filtered = (accounts || []).filter(account =>
      (account.username || "").toLowerCase().includes(q) ||
      (account.display_name || "").toLowerCase().includes(q)
    );

    $("accountList").innerHTML = filtered.map(account => {
      const marked = ownedAccountIds.has(account.id);

      return `
        <div class="item">
          <strong>
            ${esc(account.display_name || account.username)}
            ${marked ? '<span class="crown" title="Owned account">♛</span>' : ""}
          </strong>

          <p class="small">@${esc(account.username)}</p>

          <button class="btn ${marked ? "danger" : "primary"}"
            data-owner-toggle="${esc(account.id)}">
            ${marked ? "Unmark as mine" : "Mark as mine"}
          </button>
        </div>`;
    }).join("") || '<div class="empty">No matching accounts.</div>';

    $("accountList").querySelectorAll("[data-owner-toggle]").forEach(button => {
      button.addEventListener("click", async () => {
        const id = button.dataset.ownerToggle;

        if (id === currentUser.id) {
          return notify("Your own account is already the default owner.", true);
        }

        let result;

        if (ownedAccountIds.has(id)) {
          result = await db
            .from("account_ownership")
            .delete()
            .eq("target_user_id", id);

          if (!result.error) ownedAccountIds.delete(id);
        } else {
          result = await db
            .from("account_ownership")
            .insert({ target_user_id: id });

          if (!result.error) ownedAccountIds.add(id);
        }

        if (result.error) return notify(result.error.message, true);

        renderAccounts();
        notify("Ownership updated.");
      });
    });
  };

  $("accountSearch").addEventListener("input", renderAccounts);
  renderAccounts();

  $("serviceForm").addEventListener("submit", async event => {
    event.preventDefault();

    const { error } = await db
      .from("services")
      .insert({
        name: $("serviceName").value.trim(),
        slug: $("serviceSlug").value.trim().toLowerCase(),
        description: $("serviceDescription").value.trim(),
        website_url: $("serviceWebsite").value.trim() || null,
        enabled: true
      });

    if (error) return notify(error.message, true);

    await adminPage();
    notify("Service added.");
  });

  app.querySelectorAll("[data-toggle-service]").forEach(button => {
    button.addEventListener("click", async () => {
      const { error } = await db
        .from("services")
        .update({ enabled: button.dataset.enabled !== "true" })
        .eq("id", button.dataset.toggleService);

      if (error) return notify(error.message, true);

      await adminPage();
      notify("Service updated.");
    });
  });

  app.querySelectorAll("[data-remove-service]").forEach(button => {
    button.addEventListener("click", async () => {
      if (!confirm("Delete this service?")) return;

      const { error } = await db
        .from("services")
        .delete()
        .eq("id", button.dataset.removeService);

      if (error) return notify(error.message, true);

      await adminPage();
      notify("Service deleted.");
    });
  });
}

/* ROUTING */

async function render() {
  const token = ++routeToken;

  clearNotice();
  navRender();

  const path = route();

  try {
    if (path === "/") return homePage();

    if (path === "/login/signin") {
      if (currentUser) return navigate("/account");
      return authPage("signin");
    }

    if (path === "/login/signup") {
      if (currentUser) return navigate("/account");
      return authPage("signup");
    }

    if (path.startsWith("/u/")) {
      const username = decodeURIComponent(path.slice(3));
      await publicProfile(username);
      return;
    }

    if (!currentUser) {
      navigate("/login/signin");
      return;
    }

    await ensureOwnProfile();

    if (token !== routeToken) return;

    navRender();

    if (path === "/account" || path === "/accounts") return accountPage();
    if (path === "/account/editor") return editorPage();
    if (path === "/account/privacy") return privacyPage();
    if (path === "/login/auth") return servicesPage();
    if (path === "/account/links") return linksPage();
    if (path === "/admin") return adminPage();

    app.innerHTML = `
      <section class="card">
        <h1>404</h1>
        <p>This F0AX page does not exist.</p>
        <a class="btn" href="/account" data-link>Back to account</a>
      </section>`;
  } catch (error) {
    if (token !== routeToken) return;
    notify(error.message || "Unable to load this page.", true);
  }
}

async function syncSession() {
  const { data, error } = await db.auth.getSession();

  if (error) throw error;
  currentUser = data.session?.user || null;
}

window.addEventListener("popstate", render);

db.auth.onAuthStateChange((_event, session) => {
  currentUser = session?.user || null;
  setTimeout(() => render(), 0);
});

(async function start() {
  try {
    await syncSession();
    await render();
  } catch (error) {
    notify(error.message || "Could not initialise F0AX.", true);
  }
})();
