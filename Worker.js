const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...CORS,
      "Content-Type": "application/json",
      "Cache-Control": "no-store"
    }
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: CORS });
    }

    if (url.pathname === "/generate" && request.method === "POST") {
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ success: false, message: "Invalid JSON" }, 400);
      }

      // Prototype identifier only. A production version must use a
      // server-verified user/session ID and verified LootLabs completion.
      const clientId = body.clientId;
      if (
        typeof clientId !== "string" ||
        clientId.length < 8 ||
        clientId.length > 100
      ) {
        return json({ success: false, message: "Invalid client ID" }, 400);
      }

      const now = Date.now();
      const cooldownKey = `cooldown:${clientId}`;
      const cooldownValue = await env.KEYS.get(cooldownKey);
      const nextAvailable = cooldownValue ? Number(cooldownValue) : 0;

      if (nextAvailable > now) {
        return json({
          success: false,
          message: "Cooldown active",
          nextAvailable
        }, 429);
      }

      const key = `VANTYX-${crypto.randomUUID()
        .replace(/-/g, "")
        .slice(0, 20)
        .toUpperCase()}`;

      const expiresAt = now + 60 * 60 * 1000;
      const cooldownEndsAt = now + 2 * 60 * 60 * 1000;

      await env.KEYS.put(
        `key:${key}`,
        JSON.stringify({ clientId, expiresAt }),
        { expirationTtl: 60 * 60 }
      );

      await env.KEYS.put(
        cooldownKey,
        String(cooldownEndsAt),
        { expirationTtl: 2 * 60 * 60 }
      );

      return json({
        success: true,
        key,
        expiresAt,
        cooldownEndsAt
      });
    }

    if (url.pathname === "/verify" && request.method === "GET") {
      const key = url.searchParams.get("key");
      if (!key) {
        return json({ success: false, valid: false, message: "Missing key" }, 400);
      }

      const stored = await env.KEYS.get(`key:${key}`);
      if (!stored) {
        return json({ success: true, valid: false });
      }

      const record = JSON.parse(stored);
      const valid = Number(record.expiresAt) > Date.now();

      return json({
        success: true,
        valid,
        expiresAt: record.expiresAt
      });
    }

    return json({
      service: "Vantyx Key API",
      status: "online",
      endpoints: ["/generate", "/verify"]
    });
  }
};
