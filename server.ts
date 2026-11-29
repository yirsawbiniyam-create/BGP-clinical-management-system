import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";

// Load Firebase Web Config to verify Firebase Auth ID tokens on protected API routes
let firebaseWebApiKey = process.env.FIREBASE_API_KEY || "";
try {
  const cfgPath = path.join(process.cwd(), "firebase-applet-config.json");
  if (fs.existsSync(cfgPath)) {
    const parsedCfg = JSON.parse(fs.readFileSync(cfgPath, "utf-8"));
    if (parsedCfg?.apiKey) firebaseWebApiKey = String(parsedCfg.apiKey);
  }
} catch (err) {
  console.warn("Could not read firebase-applet-config.json:", err);
}

// Server-side @google/genai client (API key remains exclusively on server)
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || process.env.API_KEY || "").trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function extractGeminiError(error: any): { status: number; message: string } {
  const rawStatus = typeof error?.status === "number" ? error.status : 500;
  let message =
    typeof error?.message === "string" && error.message.trim()
      ? error.message.trim()
      : "Failed to process clinical consultation request.";

  // Unwrap nested JSON ApiError message if @google/genai serialized an HTTP error payload
  if (message.startsWith("{")) {
    try {
      const parsed = JSON.parse(message);
      const inner = parsed?.error || parsed;
      if (typeof inner?.message === "string" && inner.message.trim()) {
        message = inner.message.trim();
      }
      if (inner?.status === "PERMISSION_DENIED" || rawStatus === 403) {
        return {
          status: 403,
          message:
            "Gemini API permission denied (403). Please verify your GEMINI_API_KEY in Settings > Secrets.",
        };
      }
      if (inner?.status === "INVALID_ARGUMENT" && /api.?key/i.test(message)) {
        return {
          status: 400,
          message:
            "Invalid GEMINI_API_KEY (400). Please check your API key in Settings > Secrets.",
        };
      }
      if (inner?.status === "RESOURCE_EXHAUSTED" || rawStatus === 429) {
        return {
          status: 429,
          message:
            "Assistant rate or quota limit reached (429). Please try again shortly or check Settings > Secrets.",
        };
      }
    } catch {
      // Keep original message if not JSON
    }
  }

  const safeStatus = rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500;
  return { status: safeStatus, message };
}

async function withGeminiRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: any;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      lastError = err;
      const status = typeof err?.status === "number" ? err.status : 500;
      const retryable = status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
      if (!retryable || attempt === maxRetries) break;
      await new Promise((r) => setTimeout(r, 450 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

// Sliding-window rate limiter per IP / UID to protect /api/* from brute force & abuse
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, limit = 60, windowMs = 60_000): boolean {
  const now = Date.now();
  if (rateBuckets.size > 5000) {
    for (const [k, val] of rateBuckets.entries()) {
      if (val.resetAt <= now) rateBuckets.delete(k);
    }
  }
  const entry = rateBuckets.get(key);
  if (!entry || entry.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= limit) {
    return false;
  }
  entry.count += 1;
  return true;
}

// Short-lived cache of verified Firebase ID tokens (max 3 minutes)
const verifiedTokenCache = new Map<string, { uid: string; expiresAt: number }>();

async function verifyFirebaseBearerToken(req: express.Request): Promise<{ uid: string } | null> {
  const authHeader = String(req.headers.authorization || "");
  if (!authHeader.startsWith("Bearer ")) return null;
  const idToken = authHeader.slice(7).trim();
  if (idToken.length < 50 || idToken.length > 5000) return null;

  const now = Date.now();
  const cached = verifiedTokenCache.get(idToken);
  if (cached && cached.expiresAt > now) {
    return { uid: cached.uid };
  }

  if (!firebaseWebApiKey) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseWebApiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
        signal: controller.signal,
      }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as any;
    const uid = data?.users?.[0]?.localId;
    if (!uid || typeof uid !== "string") return null;

    if (verifiedTokenCache.size > 2000) {
      for (const [k, v] of verifiedTokenCache.entries()) {
        if (v.expiresAt <= now) verifiedTokenCache.delete(k);
      }
    }
    verifiedTokenCache.set(idToken, { uid, expiresAt: now + 180_000 });
    return { uid };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.disable("x-powered-by");

  const CRAWLER_UA_PATTERN =
    /(googlebot|google-inspectiontool|google-extended|googleother|adsbot-google|mediapartners-google|bingbot|bingpreview|msnbot|slurp|duckduckbot|baiduspider|yandex(bot|images)?|sogou|exabot|applebot|ia_archiver|archive\.org_bot|semrushbot|ahrefsbot|mj12bot|dotbot|blexbot|dataforseobot|seznambot|petalbot|yisouspider|360spider|gptbot|oai-searchbot|chatgpt-user|ccbot|perplexitybot|claudebot|anthropic-ai|bytespider|amazonbot|facebookexternalhit|facebot|twitterbot|linkedinbot|whatsapp|telegrambot|slackbot|discordbot|nikto|sqlmap|nmap|masscan|gobuster|dirbuster|nuclei|wpscan|zgrab|acunetix|nessus|openvas|hydra)/i;

  const BLOCKED_PROBE_PATH_PATTERN =
    /^\/(\.env|\.git|\.svn|\.hg|\.aws|\.ssh|wp-admin|wp-login|wp-content|xmlrpc\.php|phpinfo|phpmyadmin|pma|admin\.php|config\.php|backup\.sql|dump\.sql|server-status|actuator)/i;

  const ROBOTS_TXT_BODY = [
    "# Restricted Internal Benishangul-Gumuz Police Health Digital System",
    "User-agent: Googlebot",
    "Disallow: /",
    "User-agent: Googlebot-Image",
    "Disallow: /",
    "User-agent: Googlebot-Mobile",
    "Disallow: /",
    "User-agent: AdsBot-Google",
    "Disallow: /",
    "User-agent: Google-Extended",
    "Disallow: /",
    "User-agent: Bingbot",
    "Disallow: /",
    "User-agent: DuckDuckBot",
    "Disallow: /",
    "User-agent: Baiduspider",
    "Disallow: /",
    "User-agent: Yandex",
    "Disallow: /",
    "User-agent: *",
    "Disallow: /",
  ].join("\n");

  // Harden HTTP Security & Strict Anti-Indexing Headers on ALL responses
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-XSS-Protection", "1; mode=block");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
    res.setHeader("X-Permitted-Cross-Domain-Policies", "none");
    res.setHeader(
      "X-Robots-Tag",
      "noindex, nofollow, noarchive, nosnippet, noimageindex, noydir, notranslate"
    );
    res.setHeader("Permissions-Policy", "camera=(self), microphone=(), geolocation=()");
    if (req.secure || req.headers["x-forwarded-proto"] === "https") {
      res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    next();
  });

  // Immediately reject vulnerability scanner probe paths
  app.use((req, res, next) => {
    if (BLOCKED_PROBE_PATH_PATTERN.test(req.path)) {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
      return res.status(404).type("text/plain").send("Not Found");
    }
    next();
  });

  // Explicit crawler directives & sitemap removal
  app.get("/robots.txt", (req, res) => {
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    res.status(200).send(ROBOTS_TXT_BODY);
  });

  app.get(["/sitemap.xml", "/sitemap_index.xml"], (req, res) => {
    res.status(410).type("text/plain").send("Gone");
  });

  // Actively block search engine, AI, archive, link-preview crawlers, and exploit scanners
  app.use((req, res, next) => {
    const ua = String(req.headers["user-agent"] || "");
    if (ua && CRAWLER_UA_PATTERN.test(ua)) {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
      return res
        .status(403)
        .type("text/plain")
        .send(
          "403 Forbidden - Restricted Internal Police Health System. Search engine indexing and automated scanning are prohibited."
        );
    }
    next();
  });

  // Prevent browser/proxy caching of dynamic pages and API responses
  app.use((req, res, next) => {
    const accept = String(req.headers.accept || "");
    if (
      req.path.startsWith("/api") ||
      req.path === "/" ||
      req.path.startsWith("/verify") ||
      req.path.startsWith("/card") ||
      req.path.startsWith("/my-card") ||
      accept.includes("text/html")
    ) {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
      res.setHeader("Pragma", "no-cache");
      res.setHeader("Expires", "0");
    }
    next();
  });

  // API routes FIRST
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", database: "firebase", indexing: "blocked" });
  });

  // Smart Clinical, Laboratory, Pharmacy & Referral Assistant (Text + Optional Image)
  // Uses larger JSON limit ONLY on this route for compressed clinical images, protected by Firebase Auth + rate limit
  app.post("/api/gemini/assist", express.json({ limit: "2.5mb" }), async (req, res) => {
    try {
      const clientIp =
        (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() ||
        req.ip ||
        "unknown";
      if (!checkRateLimit(`assist:ip:${clientIp}`, 25, 60_000)) {
        return res.status(429).json({ error: "Too many assistant requests. Please wait a moment." });
      }

      if (!req.is("application/json")) {
        return res.status(415).json({ error: "Unsupported content type" });
      }

      const verifiedUser = await verifyFirebaseBearerToken(req);
      if (!verifiedUser) {
        return res.status(401).json({ error: "Authentication required for clinical assistant." });
      }
      if (!checkRateLimit(`assist:uid:${verifiedUser.uid}`, 25, 60_000)) {
        return res.status(429).json({ error: "Rate limit exceeded for this session." });
      }

      const ai = getGeminiClient();
      if (!ai) {
        return res
          .status(503)
          .json({ error: "Clinical smart assistant API key is not configured on the server." });
      }

      const { department, question, contextSummary, imageDataUrl, lang } = req.body || {};

      const allowedDepts = new Set([
        "doctor",
        "lab",
        "pharmacy",
        "injection",
        "card_room",
        "general",
      ]);
      const safeDept = allowedDepts.has(String(department)) ? String(department) : "general";

      const cleanQuestion = typeof question === "string" ? question.trim() : "";
      if (!cleanQuestion && !imageDataUrl) {
        return res.status(400).json({ error: "Please provide a clinical question or image." });
      }
      if (cleanQuestion.length > 2000) {
        return res.status(400).json({ error: "Question is too long (max 2000 chars)." });
      }

      const cleanContext =
        typeof contextSummary === "string" ? contextSummary.trim().slice(0, 2500) : "";
      const preferAmharic = lang !== "en";

      const parts: any[] = [];

      if (typeof imageDataUrl === "string" && imageDataUrl.trim()) {
        const match = imageDataUrl
          .trim()
          .match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i);
        if (!match) {
          return res.status(400).json({ error: "Invalid image format. Use JPEG, PNG, or WEBP." });
        }
        const mimeType = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
        const base64Data = match[2];
        if (base64Data.length > 2_200_000) {
          return res.status(413).json({ error: "Image payload too large (max ~1.6 MB)." });
        }
        parts.push({
          inlineData: {
            mimeType,
            data: base64Data,
          },
        });
      }

      const promptText = [
        `Active Clinic Department: ${safeDept.toUpperCase()}`,
        cleanContext ? `Anonymized Case / Inventory Context:\n${cleanContext}` : "",
        cleanQuestion
          ? `Staff Question / Clinical Search:\n${cleanQuestion}`
          : "Analyze the attached clinical/lab/medication image and guide the staff step-by-step.",
      ]
        .filter(Boolean)
        .join("\n\n");

      parts.push({ text: promptText });

      const systemInstruction = [
        "You are an expert Clinical Decision Support, Laboratory Diagnostic, Pharmacy Pharmacology, and Referral Advisor for the Benishangul-Gumuz Police Health Department Digital Clinic in Ethiopia.",
        "Follow Ethiopian Ministry of Health (MoH) Standard Treatment Guidelines (STG), WHO clinical protocols, and safe primary-to-referral hospital escalation practices.",
        preferAmharic
          ? "Respond clearly in Amharic (with key medical/drug/lab terms also noted in English parentheses so clinicians and technicians understand accurately)."
          : "Respond clearly in professional clinical English (with brief Amharic summary cues if helpful).",
        "Be practical, concise, structured, and focused on immediate patient safety: clarify what to check, what steps to take now, when to consult Lab/Pharmacy/Doctor internally, and clear red-flag criteria for referral to a General/Referral Hospital.",
        "If an image is attached (such as a lab slide/strip, prescription slip, wound/skin finding, or medication label), carefully interpret what is visible while noting any limitations of image quality.",
        "Always include a clear medical safety disclaimer reminding the clinician/technician to confirm with physical examination and official guidelines.",
      ].join(" ");

      const response = await withGeminiRetry(() =>
        ai.models.generateContent({
          model: "gemini-4-hydrogen",
          contents: { parts },
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                summary: {
                  type: Type.STRING,
                  description: "Direct answer and clinical/lab/pharmacy assessment.",
                },
                action_steps: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: "Concrete step-by-step clinical, diagnostic, or dispensing actions.",
                },
                red_flags_and_referral: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description:
                    "Danger/red-flag signs and exact criteria or stabilization steps before hospital referral.",
                },
                department_collaboration: {
                  type: Type.STRING,
                  description:
                    "How Doctor, Laboratory, Pharmacy, and Injection rooms should coordinate or what to double-check together.",
                },
                disclaimer: {
                  type: Type.STRING,
                  description: "Brief clinical verification safety reminder.",
                },
              },
              required: [
                "summary",
                "action_steps",
                "red_flags_and_referral",
                "department_collaboration",
                "disclaimer",
              ],
            },
          },
        })
      );

      let rawText = (response.text || "").trim();
      if (!rawText) {
        return res.status(502).json({ error: "Empty response from clinical assistant model." });
      }
      // Strip optional markdown JSON fences if returned
      rawText = rawText.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();

      try {
        const parsed = JSON.parse(rawText);
        return res.json({
          summary: String(parsed?.summary || rawText),
          action_steps: Array.isArray(parsed?.action_steps) ? parsed.action_steps.map(String) : [],
          red_flags_and_referral: Array.isArray(parsed?.red_flags_and_referral)
            ? parsed.red_flags_and_referral.map(String)
            : [],
          department_collaboration: String(parsed?.department_collaboration || ""),
          disclaimer: String(
            parsed?.disclaimer ||
              "Confirm with physical examination, vital signs, and official Ethiopian MoH clinical guidelines."
          ),
        });
      } catch {
        return res.json({
          summary: rawText,
          action_steps: [],
          red_flags_and_referral: [],
          department_collaboration: "",
          disclaimer:
            "Confirm with physical examination, vital signs, and official Ethiopian MoH clinical guidelines.",
        });
      }
    } catch (error: any) {
      console.error("Clinical Assistant Error:", error);
      const { status, message } = extractGeminiError(error);
      return res.status(status).json({ error: message });
    }
  });

  // Global JSON parser for standard lightweight API routes
  app.use(express.json({ limit: "256kb" }));

  // Secure Gemini Translation Proxy with strict validation & rate-limiting
  app.post("/api/gemini", async (req, res) => {
    try {
      const clientIp =
        (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() ||
        req.ip ||
        "unknown";
      if (!checkRateLimit(`translate:${clientIp}`, 60, 60_000)) {
        return res.status(429).json({ error: "Too many translation requests. Please wait a moment." });
      }

      if (!req.is("application/json")) {
        return res.status(415).json({ error: "Unsupported content type" });
      }

      const { prompt } = req.body || {};
      if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 600) {
        return res.status(400).json({ error: "Invalid translation prompt" });
      }

      const ai = getGeminiClient();
      if (!ai) {
        return res.status(503).json({ error: "Translation service not configured" });
      }

      const response = await withGeminiRetry(() =>
        ai.models.generateContent({
          model: "gemini-4-hydrogen",
          contents: prompt.trim(),
          config: { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
        })
      );

      return res.json({ text: response.text || "" });
    } catch (error: any) {
      console.error("Gemini Proxy Error:", error);
      const { status, message } = extractGeminiError(error);
      return res.status(status).json({ error: message });
    }
  });

  // Unmatched /api/* routes return JSON 404 (never fall through to Vite/HTML)
  app.use("/api", (req, res) => {
    res.status(404).json({ error: `API endpoint not found: ${req.method} ${req.originalUrl}` });
  });

  // Express JSON error middleware (handles PayloadTooLargeError, malformed JSON, etc. as JSON)
  app.use(
    (
      err: any,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (!req.path.startsWith("/api")) {
        return next(err);
      }
      console.error("API Middleware Error:", err);
      const status =
        typeof err?.status === "number"
          ? err.status
          : typeof err?.statusCode === "number"
          ? err.statusCode
          : 500;
      const safeStatus = status >= 400 && status < 600 ? status : 500;
      const msg =
        err?.type === "entity.too.large"
          ? "Request payload too large. Please attach a smaller image."
          : err?.message || "Unexpected server error.";
      return res.status(safeStatus).json({ error: msg });
    }
  );

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });

  return app;
}

const appPromise = startServer();
export default appPromise;
