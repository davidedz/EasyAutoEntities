// Prepares a freshly started test server: user, floors, areas, labels, dashboard.
//   docker exec eec-node node dev/seed.mjs http://host.docker.internal:8123
// The user below exists only on these local test servers.
const URL_ = process.argv[2] ?? "http://host.docker.internal:8123";
const USER = { username: "dev", password: "dev-only-local" };
const CLIENT = `${URL_}/`;

const post = async (path, body, token) => {
  const form = body instanceof URLSearchParams;
  const res = await fetch(URL_ + path, {
    method: "POST",
    headers: {
      ...(!form && { "Content-Type": "application/json" }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: form ? body : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return res.json();
};

const steps = await (await fetch(URL_ + "/api/onboarding")).json();
const isNew = !steps.find((s) => s.step === "user").done;
let code;
if (isNew) {
  const user = { ...USER, name: "Dev", client_id: CLIENT, language: "it" };
  code = (await post("/api/onboarding/users", user)).auth_code;
} else {
  const flow = await post("/auth/login_flow", { client_id: CLIENT, handler: ["homeassistant", null], redirect_uri: CLIENT });
  code = (await post(`/auth/login_flow/${flow.flow_id}`, { ...USER, client_id: CLIENT })).result;
}
const { access_token: token } = await post(
  "/auth/token",
  new URLSearchParams({ client_id: CLIENT, grant_type: "authorization_code", code })
);
if (isNew) {
  await post("/api/onboarding/core_config", {}, token);
  await post("/api/onboarding/analytics", {}, token);
  await post("/api/onboarding/integration", { client_id: CLIENT, redirect_uri: CLIENT }, token);
}

const ws = new WebSocket(URL_.replace("http", "ws") + "/api/websocket");
const waiting = new Map();
let nextId = 1;
await new Promise((resolve, reject) => {
  ws.onmessage = ({ data }) => {
    const msg = JSON.parse(data);
    if (msg.type === "auth_required") ws.send(JSON.stringify({ type: "auth", access_token: token }));
    else if (msg.type === "auth_ok") resolve();
    else if (msg.type === "auth_invalid") reject(new Error(msg.message));
    else {
      const { ok, fail } = waiting.get(msg.id);
      msg.success ? ok(msg.result) : fail(new Error(JSON.stringify(msg.error)));
    }
  };
});
const call = (msg) =>
  new Promise((ok, fail) => {
    const id = nextId++;
    waiting.set(id, { ok, fail });
    ws.send(JSON.stringify({ id, ...msg }));
  });

const floors = {};
const oldFloors = await call({ type: "config/floor_registry/list" });
for (const [name, level] of [["Piano terra", 0], ["Primo piano", 1]]) {
  const floor =
    oldFloors.find((f) => f.name === name) ??
    (await call({ type: "config/floor_registry/create", name, level }));
  floors[name] = floor.floor_id;
}
const existing = await call({ type: "config/area_registry/list" });
const areas = [];
for (const [name, floor, icon] of [
  ["Soggiorno", "Piano terra", "mdi:sofa"],
  ["Cucina", "Piano terra", "mdi:silverware-fork-knife"],
  ["Camera", "Primo piano", "mdi:bed"],
  ["Studio", "Primo piano", "mdi:desk"],
]) {
  const old = existing.find((a) => a.name === name);
  const fields = { name, floor_id: floors[floor], icon };
  const area = await call(
    old
      ? { type: "config/area_registry/update", area_id: old.area_id, ...fields }
      : { type: "config/area_registry/create", ...fields }
  );
  areas.push(area.area_id);
}
const label =
  (await call({ type: "config/label_registry/list" })).find((l) => l.name === "Notte") ??
  (await call({ type: "config/label_registry/create", name: "Notte", icon: "mdi:weather-night" }));

let entities;
do {
  // The demo integration registers its entities a little after the server starts answering.
  await new Promise((resolve) => setTimeout(resolve, 1000));
  entities = await call({ type: "config/entity_registry/list" });
} while (!entities.some((e) => e.entity_id === "light.bed_light"));
const useful = entities.filter((e) => /^(light|switch|fan|climate|cover|sensor|media_player|input_boolean)\./.test(e.entity_id));
let i = 0;
for (const { entity_id, device_id } of useful) {
  // One in six stays without an area, to exercise the "no area" group.
  const area_id = i % 6 === 5 ? null : areas[i % areas.length];
  const labels = i % 5 === 0 ? [label.label_id] : [];
  try {
    await call({ type: "config/entity_registry/update", entity_id, area_id });
  } catch {
    // Since 2026.12 an entity without a name of its own takes the area from its device only.
    await call({ type: "config/device_registry/update", device_id, area_id });
  }
  await call({ type: "config/entity_registry/update", entity_id, labels });
  i++;
}

if (isNew) {
  await call({ type: "lovelace/resources/create", res_type: "module", url: "/local/easy-entities-card.js" });
await call({ type: "lovelace/dashboards/create", url_path: "prova-card", title: "Prova", mode: "storage", show_in_sidebar: true, require_admin: false });
await call({
  type: "lovelace/config/save",
  url_path: "prova-card",
  config: { views: [{ title: "Prova", type: "sections", sections: [{ type: "grid", cards: [] }] }] },
});
}
console.log(`${URL_}: ${useful.length} entities placed in ${areas.length} areas`);
ws.close();
