// Squabble Squasher push notifications.
// Supabase: Edge Functions -> Deploy a new function -> Via Editor -> name it "push" -> paste this -> Deploy.
// Then turn OFF "Enforce JWT verification" for this function (it checks its own secret instead).
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Content-Type": "application/json" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: CORS });

// VAPID keys are made once and kept in the private push_config table (never leaves Supabase).
let keys: { publicKey: string; privateKey: string } | null = null;
async function cfg(key: string) {
  const { data, error } = await sb.from("push_config").select("value").eq("key", key).maybeSingle();
  if (error) console.error("push_config read failed:", error.message);
  return data?.value as string | undefined;
}
async function vapid() {
  if (keys) return keys;
  let pub = await cfg("vapid_public"), priv = await cfg("vapid_private");
  if (!pub || !priv) {
    const k = webpush.generateVAPIDKeys();
    const { error } = await sb.from("push_config").upsert([{ key: "vapid_public", value: k.publicKey }, { key: "vapid_private", value: k.privateKey }]);
    if (error) console.error("could not save keys:", error.message);
    pub = k.publicKey; priv = k.privateKey;
  }
  webpush.setVapidDetails("https://watts31.github.io/squabble-squasher/", pub, priv);
  return (keys = { publicKey: pub, privateKey: priv });
}

type D = Record<string, any>;
const has = (r: D | undefined, p: string) => !!r && r.picks && r.picks[p] != null;

// Who has to do something right now?
function needs(d: D | null): Set<string> {
  const out = new Set<string>();
  if (!d) return out;
  if (d.ffa) {
    if (d.phase === "match") for (const p of d.players || []) if (!has(d.rounds?.[0], p)) out.add(p);   // you sign before you play
    return out;
  }
  if (d.phase === "contract" && d.reviewer) out.add(d.reviewer);
  if (d.phase === "match") { const rr = d.rounds?.[d.rounds.length - 1]; for (const p of d.players || []) if (!has(rr, p)) out.add(p); }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method === "GET") return json({ publicKey: (await vapid()).publicKey });

  const secret = await cfg("hook_secret"), got = req.headers.get("x-hook-secret");
  if (!secret || got !== secret) {
    const why = !secret ? "function could not read hook_secret from push_config" : !got ? "request had no x-hook-secret header" : "x-hook-secret did not match";
    console.error("rejected:", why);
    return json({ error: why }, 401);
  }
  const { record, old_record } = await req.json();
  const d: D = record?.data, o: D | null = old_record?.data ?? null;
  if (!d) return json({ ok: true, sent: 0 });

  // frozen (blocked) dockets stay quiet
  if (record.rivalry) {
    const { data: rv } = await sb.from("rivalries").select("blocked_by").eq("id", record.rivalry).maybeSingle();
    if (rv?.blocked_by) return json({ ok: true, sent: 0 });
  }

  const ids = new Set<string>([...(d.players || []), d.author].filter(Boolean));
  const { data: profs } = await sb.from("profiles").select("id,name").in("id", [...ids]);
  const nm = (id: string) => profs?.find((p) => p.id === id)?.name || "Someone";
  let court = "your court";
  if (d.ffa && record.household) {
    const { data: h } = await sb.from("households").select("name").eq("id", record.household).maybeSingle();
    if (h?.name) court = h.name;
  }
  const q = `“${d.q || "a squabble"}”`, cs = d.no ? ` · Case #${d.no}` : "";
  const other = (u: string) => (d.players || []).find((p: string) => p !== u);

  const msgs = new Map<string, { title: string; body: string }>();
  const nowNeeds = needs(d), before = needs(o);
  const phaseChanged = !o || o.phase !== d.phase;

  if (d.phase === "verdict" && o?.phase === "contract" && o?.mode === "appeal") {
    // appeal turned down: tell the other side only
    const winner = o.origWinner, appellant = (d.appeal || {}).by || other(winner);
    if (/denied/i.test(d.result?.ref || "")) msgs.set(appellant, { title: `${nm(winner)} denied your appeal`, body: `The verdict on ${q} stands.` });
    else msgs.set(winner, { title: `${nm(appellant)} withdrew the appeal`, body: `Your win on ${q} stands.` });
  } else if (d.phase === "verdict" && phaseChanged) {
    const r = d.result || {};
    for (const u of d.players || []) {
      if (d.ffa) msgs.set(u, { title: `Verdict in ${court}`, body: `${r.lp === u ? "You came" : nm(r.lp) + " came"} last. ${r.terms || ""}`.trim() });
      else msgs.set(u, { title: (d.mode === "appeal" ? "Appeal ruling: " : "") + (r.wp === u ? "You won! 🏆" : `${nm(r.wp)} won`), body: `${q}. ${r.terms || ""}`.trim() });
    }
  } else if (d.phase === "rejected" && phaseChanged) {
    for (const u of d.players || []) if (u !== d.rejectedBy) msgs.set(u, { title: `${nm(d.rejectedBy)} tore up the terms`, body: `${q}${cs}. Draft new ones?` });
  } else {
    for (const u of nowNeeds) {
      if (before.has(u) && !(d.phase === "contract" && o?.reviewer !== d.reviewer)) continue;
      if (d.ffa) {
        if (u === d.author) continue;
        msgs.set(u, { title: `${nm(d.author)} filed a group case`, body: `${q} in ${court}. Sign and play.` });
      } else if (d.phase === "contract") {
        const a = nm(other(u)), ap = d.mode === "appeal", again = o?.phase === "contract" && o?.mode === d.mode;
        msgs.set(u, {
          title: ap ? (again ? `${a} countered the appeal` : `${a} filed an appeal`) : again ? `${a} amended the terms` : `${a} sent you terms`,
          body: `${q}${cs}. ${ap ? "Accept, amend or deny." : "Your signature needed."}`,
        });
      } else if (d.phase === "match") {
        const a = nm(other(u)), n = (d.rounds || []).length;
        if (o?.phase === "contract" && d.mode === "appeal") msgs.set(u, { title: "Appeal accepted! ⚖️", body: `${a} took the deal on ${q}. Rematch time.` });
        else if (o?.phase === "contract") msgs.set(u, { title: "Contract is binding! ⚖️", body: `${a} signed ${q}. Time to play.` });
        else msgs.set(u, { title: "Your move", body: n > 1 ? `Round ${n} of ${q} is waiting on you.` : `${a} played in ${q}. Your turn.` });
      }
    }
  }
  if (!msgs.size) return json({ ok: true, sent: 0 });

  await vapid();
  const { data: subs } = await sb.from("push_subscriptions").select("*").in("member", [...msgs.keys()]);
  let sent = 0;
  await Promise.all((subs || []).map(async (s) => {
    const m = msgs.get(s.member)!;
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify({ ...m, case: record.id }), { TTL: 60 * 60 * 24 });
      sent++;
    } catch (e: any) {
      if (e?.statusCode === 404 || e?.statusCode === 410) await sb.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
      else console.error("push failed", e?.statusCode, e?.body || e?.message);
    }
  }));
  return json({ ok: true, sent });
});
