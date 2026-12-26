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

const { auth_code } = await post("/api/onboarding/users", {
  ...USER, name: "Dev", client_id: CLIENT, language: "it",
});
const { access_token: token } = await post(
  "/auth/token",
  new URLSearchParams({ client_id: CLIENT, grant_type: "authorization_code", code: auth_code })
);
await post("/api/onboarding/core_config", {}, token);
await post("/api/onboarding/analytics", {}, token);
await post("/api/onboarding/integration", { client_id: CLIENT, redirect_uri: CLIENT }, token);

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
for (const [name, level] of [["Piano terra", 0], ["Primo piano", 1]]) {
  floors[name] = (await call({ type: "config/floor_registry/create", name, level })).floor_id;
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
const label = await call({ type: "config/label_registry/create", name: "Notte", icon: "mdi:weather-night" });

const entities = await call({ type: "config/entity_registry/list" });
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

await call({ type: "lovelace/resources/create", res_type: "module", url: "/local/easy-entities-card.js" });
await call({ type: "lovelace/dashboards/create", url_path: "prova-card", title: "Prova", mode: "storage", show_in_sidebar: true, require_admin: false });
await call({
  type: "lovelace/config/save",
  url_path: "prova-card",
  config: { views: [{ title: "Prova", type: "sections", sections: [{ type: "grid", cards: [] }] }] },
});
console.log(`${URL_}: ${useful.length} entities placed in ${areas.length} areas`);
ws.close();
