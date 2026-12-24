"use strict";

// Player names and rater names are only ever put into the page with textContent.

const INFO = {
  timing: ["Timing", "few dot balls, rotates the strike"],
  power: ["Power", "fours and sixes"],
  technique: ["Technique", "hard to get out"],
  spin_play: ["Spin play", "against spin compared with pace"],
  threat: ["Threat", "takes wickets"],
  accuracy: ["Accuracy", "few runs and wides"],
  death: ["Death bowling", "the last overs"],
  catching: ["Catching", "holds chances"],
  ground: ["Ground fielding", "saves runs, run-outs"],
  keeping: ["Keeping", "only matters for keepers"],
  captaincy: ["Captaincy", "70 is an average captain"],
};
const GROUPS = [
  ["Batting", ["timing", "power", "technique", "spin_play"]],
  ["Bowling", ["threat", "accuracy", "death"]],
  ["Fielding", ["catching", "ground", "keeping"]],
  ["Leadership", ["captaincy"]],
];
const COMPARE = {
  batter: ["timing", "power", "technique", "spin_play"],
  keeper: ["timing", "power", "technique", "keeping"],
  allrounder: ["power", "technique", "threat", "accuracy"],
  pace: ["threat", "accuracy", "death", "catching"],
  spin: ["threat", "accuracy", "death", "catching"],
};

const $ = (id) => document.getElementById(id);
const phone = window.matchMedia("(max-width: 720px)");
let token = "";
// the copy published on lemmaipsum.xyz saves to the API host; served locally it is same-origin
const API = /(^|\.)lemmaipsum\.xyz$/.test(location.hostname) ? "https://rate.sajax.tech" : "";
let players = [];
let votes = {};
let fieldIndex = {};
let current = null;
let queue = Promise.resolve();

function el(tag, text, attributes) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  for (const [name, value] of Object.entries(attributes || {})) node.setAttribute(name, value);
  return node;
}

function say(text) { $("message").textContent = text; }

function group(role) {
  if (role === "Batter_WK") return "keeper";
  if (role.startsWith("All-Rounder")) return "allrounder";
  if (role.startsWith("Bowler_Pace")) return "pace";
  if (role.startsWith("Bowler")) return "spin";
  return "batter";
}

const roleText = (role) => role.replace("Batter_WK", "Wicketkeeper batter").replaceAll("_", " ");
const rated = (player) => Boolean(votes[player.key]);
const myVote = (player, field) => votes[player.key]?.[field];
const shown = (player, field) => myVote(player, field) ?? player.defaults[fieldIndex[field]];
const markText = (player) => `${player.bat}/${player.bowl}${rated(player) ? "  rated" : ""}`;

// list

function matches(player) {
  const words = $("search").value.trim().toLowerCase().split(/\s+/);
  const role = $("role").value;
  return (!role || player.group === role) && words.every((word) => player.key.includes(word));
}

const visible = () => players.filter((p) => matches(p) && !($("unrated").checked && rated(p)));

function showPlayer() {
  document.body.classList.add("open");
  if (phone.matches) window.scrollTo(0, 0);
}

function listItem(player) {
  const button = el("button", undefined, { type: "button" });
  button.append(el("span", player.name), el("span", markText(player), { class: "mark" }));
  if (player === current) button.setAttribute("aria-current", "true");
  button.addEventListener("click", () => { select(player); showPlayer(); });
  player.button = button;
  const item = el("li");
  item.append(button);
  return item;
}

function renderList() {
  players.forEach((p) => { p.button = null; });
  const rows = visible();
  $("list").replaceChildren(...rows.map(listItem));
  $("count").textContent = `${rows.length} shown`;
}

function refreshMarks(player) {
  if (player.button) player.button.lastChild.textContent = markText(player);
  $("progress").textContent = `${players.filter(rated).length} of ${players.length} rated`;
}

// saving

function send(path, body) {
  queue = queue.then(async () => {
    try {
      const response = await fetch(API + path, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Rater-Token": token },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error((await response.json()).error);
      return true;
    } catch (error) {
      say(`Not saved (${body.player}): ${error.message}. Reload the page and try again.`);
      return false;
    }
  });
  return queue;
}

function save(player, values) {
  votes[player.key] = { ...votes[player.key], ...values };
  refreshMarks(player);
  refreshEditor(player);
  send("/api/vote", { player: player.key, ratings: values }).then((ok) => {
    if (ok) say(`Saved ${player.name}.`);
  });
}

// editor

function parse(text) {
  if (!/^\s*\d{1,3}\s*$/.test(text)) return null;
  return Math.min(99, Math.max(1, Number(text)));
}

const clamp = (value) => String(Math.min(99, Math.max(1, value)));

// Only a different number counts as a vote.
function change(player, field, raw) {
  const value = parse(raw);
  const input = $(`f-${field}`);
  if (value === null) {
    input.value = shown(player, field);
    say("Ratings are whole numbers from 1 to 99.");
    return;
  }
  if (value === shown(player, field)) {
    input.value = value;
    return;
  }
  save(player, { [field]: value });
}

function fieldRow(player, field) {
  const [title, hint] = INFO[field];
  const row = el("div", undefined, { class: "row", id: `r-${field}` });
  const label = el("label", title, { for: `f-${field}` });
  label.append(el("small", hint));
  const input = el("input", undefined, {
    id: `f-${field}`, type: "text", inputmode: "numeric", maxlength: "3", autocomplete: "off", "data-field": field,
  });
  input.addEventListener("change", () => { if (input.isConnected) change(player, field, input.value); });
  input.addEventListener("focus", () => input.select());
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      confirmAll(true);
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      const by = (event.key === "ArrowUp" ? 1 : -1) * (event.shiftKey ? 5 : 1);
      change(player, field, clamp((parse(input.value) ?? shown(player, field)) + by));
    }
  });
  const stepper = (by) => {
    const button = el("button", by > 0 ? "+5" : "-5",
      { type: "button", tabindex: "-1", "aria-label": `${title} ${by > 0 ? "up" : "down"} 5` });
    button.addEventListener("click", () => change(player, field, clamp(shown(player, field) + by)));
    return button;
  };
  row.append(label, stepper(-5), input, stepper(5), el("span", "", { class: "state" }));
  return row;
}

function refreshEditor(player) {
  if (player !== current) return;
  for (const [field, index] of Object.entries(fieldIndex)) {
    const row = $(`r-${field}`);
    const mine = myVote(player, field);
    row.classList.toggle("voted", mine !== undefined);
    row.querySelector("input").value = shown(player, field);
    row.querySelector(".state").textContent =
      mine === undefined ? "prefilled" : `your vote (was ${player.defaults[index]})`;
  }
  $("clear").disabled = !rated(player);
  renderSimilar(player);
}

function renderSimilar(player) {
  const distance = (other) => Math.abs(other.bat - player.bat) + Math.abs(other.bowl - player.bowl) +
    (other.role === player.role ? 0 : 3) + (other.archetype === player.archetype ? 0 : 2);
  const near = players.filter((p) => p !== player && p.group === player.group)
    .sort((a, b) => distance(a) - distance(b)).slice(0, 8);
  const fields = COMPARE[player.group];
  const head = el("tr");
  head.append(...["Player", "Bat", "Bowl", ...fields.map((f) => INFO[f][0])].map((t) => el("th", t)));
  const rows = [player, ...near].map((other) => {
    const row = el("tr");
    const name = el("td");
    if (other === player) {
      name.textContent = `${other.name} (this player)`;
    } else {
      const button = el("button", other.name, { type: "button" });
      button.addEventListener("click", () => { select(other); window.scrollTo(0, 0); });
      name.append(button);
    }
    row.append(name, el("td", other.bat), el("td", other.bowl));
    for (const field of fields) {
      row.append(el("td", shown(other, field), myVote(other, field) === undefined ? {} : { class: "voted" }));
    }
    return row;
  });
  $("similar").replaceChildren(head, ...rows);
}

function select(player) {
  current?.button?.removeAttribute("aria-current");
  current = player;
  player.button?.setAttribute("aria-current", "true");
  player.button?.scrollIntoView({ block: "nearest" });
  $("name").textContent = player.name;
  const shared = player.rows > 1 ? `. ${player.rows} rows share this name; the game uses the first` : "";
  $("about").textContent =
    `${roleText(player.role)}. ${player.archetype}. Bat ${player.bat}, bowl ${player.bowl}${shared}`;
  const sets = GROUPS.map(([title, fields]) => {
    const set = el("fieldset");
    set.append(el("legend", title), ...fields.map((field) => fieldRow(player, field)));
    return set;
  });
  $("fields").replaceChildren(...sets);
  refreshEditor(player);
}

// actions

function nextUnrated(focus) {
  const open = players.filter((p) => matches(p) && !rated(p) && p !== current);
  const next = open.find((p) => p.index > current.index) || open[0];
  if (!next) {
    say("No unrated players left in this filter.");
    return;
  }
  if ($("unrated").checked) renderList();
  select(next);
  showPlayer();
  if (focus) $("f-timing").focus();
}

function confirmAll(focus) {
  if (!current) return;
  const player = current;
  const values = {};
  for (const field of Object.keys(fieldIndex)) {
    const value = parse($(`f-${field}`).value) ?? shown(player, field);
    // keeping is not confirmed in bulk for players who do not keep
    const skip = field === "keeping" && player.group !== "keeper" &&
      myVote(player, field) === undefined && value === shown(player, field);
    if (!skip) values[field] = value;
  }
  save(player, values);
  nextUnrated(focus);
}

function clearVotes() {
  const player = current;
  delete votes[player.key];
  refreshMarks(player);
  refreshEditor(player);
  send("/api/clear", { player: player.key }).then((ok) => {
    if (ok) say(`Removed your votes for ${player.name}.`);
  });
}

function move(direction) {
  const rows = visible();
  if (!rows.length) return;
  const index = rows.indexOf(current);
  select(rows[index < 0 ? 0 : Math.min(rows.length - 1, Math.max(0, index + direction))]);
}

function keys(event) {
  if (event.ctrlKey || event.metaKey || event.altKey || !current) return;
  const active = document.activeElement;
  if (event.key === "Escape") {
    active.blur();
    return;
  }
  if (active.matches("input[type=text], input[type=search], select")) {
    // letters typed in a number box are shortcuts, since only digits belong there
    if (!active.dataset.field || !["n", "j", "k", "/"].includes(event.key)) return;
    active.blur();
  }
  const actions = {
    "/": () => { document.body.classList.remove("open"); $("search").focus(); },
    n: () => nextUnrated(false),
    j: () => move(1),
    k: () => move(-1),
  };
  if (Object.hasOwn(actions, event.key)) {
    event.preventDefault();
    actions[event.key]();
  }
}

// start

function readToken() {
  const match = location.hash.match(/token=([A-Za-z0-9_-]+)/);
  if (match) {
    localStorage.setItem("rater-token", match[1]);
    // keep the key out of the address bar and history
    history.replaceState(null, "", location.pathname);
  }
  return localStorage.getItem("rater-token") || "";
}

async function start() {
  token = readToken();
  if (!token) {
    say("Open the personal link you were sent. It signs you in.");
    return;
  }
  say("Loading...");
  const response = await fetch(API + "/api/state", { headers: { "X-Rater-Token": token } });
  if (!response.ok) {
    say("This link is not valid any more. Ask for a new one.");
    return;
  }
  const state = await response.json();
  fieldIndex = Object.fromEntries(state.fields.map((field, index) => [field, index]));
  players = state.players.map(([key, name, role, archetype, bat, bowl, defaults, rows], index) =>
    ({ key, name, role, archetype, bat, bowl, defaults, rows, index, group: group(role) }));
  // no prototype, so a player called "constructor" is an ordinary key
  votes = Object.assign(Object.create(null), state.votes);
  $("who").textContent = `Rating as ${state.rater}`;
  $("main").hidden = false;
  say("");
  renderList();
  refreshMarks(players[0]);
  select(players.find((p) => !rated(p)) || players[0]);
}

$("search").addEventListener("input", renderList);
$("search").addEventListener("keydown", (event) => {
  const first = visible()[0];
  if (event.key === "Enter" && first) {
    select(first);
    showPlayer();
    $("f-timing").focus();
  }
});
$("role").addEventListener("change", renderList);
$("unrated").addEventListener("change", renderList);
$("next").addEventListener("click", () => nextUnrated(false));
$("next-top").addEventListener("click", () => nextUnrated(false));
$("confirm").addEventListener("click", () => confirmAll(false));
$("clear").addEventListener("click", clearVotes);
$("back").addEventListener("click", () => { document.body.classList.remove("open"); renderList(); });
document.addEventListener("keydown", keys);
window.addEventListener("hashchange", () => location.reload());

start().catch(() => say("Could not reach the server."));
