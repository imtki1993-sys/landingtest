"use client";
// Rendu d'une landing page (publique, aperçu ?preview=1 et aperçu de l'éditeur).
// Toutes les pages sont affichées par un template LandPro ; les anciennes pages
// sont converties à l'affichage (components/landpro/legacy.ts).
// Ce composant gère aussi : chargement des données, suivi des visites,
// Pixel Meta, envoi des commandes.
import { useParams } from "next/navigation";
import React, { useEffect, useRef, useState } from "react";
import LandingTemplateV4 from "../../../components/LandingTemplateV4";
import GeminiLanding, { type GeminiOrder } from "../../../components/public/GeminiLanding";
import { toTemplateData } from "../../../components/landpro/legacy";
import { fbcFromClickId, metaCurrency, metaValue, purchaseEventId } from "@landpro/shared/meta-events";

const fbq = (...args: unknown[]) => (window as any).fbq?.(...args);
const readCookie = (k: string) =>
  document.cookie
    .split("; ")
    .find((c) => c.startsWith(k + "="))
    ?.slice(k.length + 1);
/** Provenance pub enregistrée à l'arrivée sur la landing (paramètres UTM). */
function savedUtm(): Record<string, string> | undefined {
  try {
    return JSON.parse(sessionStorage.getItem("lm_utm") || "null") || undefined;
  } catch {
    return undefined;
  }
}

/** Identifiants navigateur Meta pour l'API Conversions (_fbp, _fbc ou fbclid de la visite). */
function metaBrowserIds() {
  let fbc = readCookie("_fbc");
  if (!fbc) {
    try {
      const raw = sessionStorage.getItem("lm_fbclid");
      if (raw) {
        const { id, t } = JSON.parse(raw);
        fbc = fbcFromClickId(id, t);
      }
    } catch {}
  }
  return { fbp: readCookie("_fbp"), fbc };
}

export default function LandingClient({
  initialData,
  initialSlug,
  builderMode = false,
  onSectionSelect,
  viewportMode,
}: {
  initialData?: any;
  initialSlug?: string;
  builderMode?: boolean;
  onSectionSelect?: (id: string) => void;
  viewportMode?: "desktop" | "tablet" | "mobile";
}) {
  const params = useParams<{ slug: string }>(),
    slug = initialSlug || (typeof params?.slug === "string" ? params.slug : "");
  const [data, setData] = useState<any>(initialData || null),
    [sent, setSent] = useState(false),
    [error, setError] = useState("");
  const trackedForm = useRef(false);
  const sending = useRef(false);

  // Éditeur : les données viennent du brouillon en cours de modification
  useEffect(() => {
    if (builderMode && initialData) setData(initialData);
  }, [builderMode, initialData]);

  // Aperçu ?preview=1 (ou rendu sans données serveur) : chargement côté navigateur
  useEffect(() => {
    if (initialData || !slug) return;
    const preview = new URLSearchParams(location.search).get("preview") === "1";
    fetch("/api/landing/" + slug + (preview ? "?preview=1" : ""))
      .then(async (r) => {
        const x = await r.json();
        if (!r.ok) throw new Error(x.error || "Page introuvable");
        return x;
      })
      .then(setData)
      .catch((e) => setError(e.message));
  }, [slug, initialData]);

  // Suivi des visites (statistiques LandPro) et Pixel Meta — jamais en aperçu (?preview=1) ni dans l'éditeur
  useEffect(() => {
    if (builderMode || !data?.id) return;
    const q = new URLSearchParams(location.search);
    if (q.get("preview") === "1") return;
    const sid = sessionStorage.getItem("lm_sid") || crypto.randomUUID(),
      vid = localStorage.getItem("lm_vid") || crypto.randomUUID();
    sessionStorage.setItem("lm_sid", sid);
    localStorage.setItem("lm_vid", vid);
    if (q.get("fbclid")) sessionStorage.setItem("lm_fbclid", JSON.stringify({ id: q.get("fbclid"), t: Date.now() }));
    // Provenance pub (dernier clic) : gardée pour la commande, même si l'URL change entre-temps
    if (q.get("utm_campaign") || q.get("utm_source")) {
      const utm: Record<string, string> = {};
      for (const k of ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"]) {
        const v = q.get(k);
        if (v) utm[k] = v;
      }
      sessionStorage.setItem("lm_utm", JSON.stringify(utm));
    }
    const track = (event: string) =>
      fetch("/api/track", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          slug,
          event,
          session_id: sid,
          visitor_id: vid,
          path: location.pathname,
          referrer: document.referrer,
          utm_source: q.get("utm_source"),
          utm_medium: q.get("utm_medium"),
          utm_campaign: q.get("utm_campaign"),
          utm_content: q.get("utm_content"),
          utm_term: q.get("utm_term"),
          fbclid: q.get("fbclid"),
        }),
        keepalive: true,
      }).catch(() => {});
    (window as any).lmTrack = track;
    track("PAGE_VIEW");
    const pixelId = String(data.metaPixelId || "").replace(/\D/g, "");
    if (pixelId) {
      const w: any = window;
      if (!w.fbq) {
        // Code d'installation officiel du Pixel Meta
        const n: any = (w.fbq = function () {
          n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
        });
        if (!w._fbq) w._fbq = n;
        n.push = n;
        n.loaded = true;
        n.version = "2.0";
        n.queue = [];
        const s = document.createElement("script");
        s.async = true;
        s.src = "https://connect.facebook.net/en_US/fbevents.js";
        document.head.appendChild(s);
      }
      // Un seul init / PageView par pixel et par page, même si le composant se remonte
      const done: Set<string> = (w.__lpPixels ||= new Set());
      if (!done.has(pixelId)) {
        done.add(pixelId);
        w.fbq("init", pixelId, { external_id: vid });
        w.fbq("track", "PageView");
        w.fbq("track", "ViewContent", {
          content_type: "product",
          content_ids: [String(data.id)],
          content_name: String(data.name || ""),
          value: metaValue(data.price),
          currency: metaCurrency(data.content?.currency),
        });
      }
    }
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - innerHeight,
        p = max > 0 ? scrollY / max : 0;
      if (p >= 0.5 && !sessionStorage.getItem("lm_s50")) {
        sessionStorage.setItem("lm_s50", "1");
        track("SCROLL_50");
      }
      if (p >= 0.98 && !sessionStorage.getItem("lm_s100")) {
        sessionStorage.setItem("lm_s100", "1");
        track("SCROLL_100");
      }
    };
    addEventListener("scroll", onScroll, { passive: true });
    return () => removeEventListener("scroll", onScroll);
  }, [data?.id]);

  // Début de remplissage du formulaire (statistiques + InitiateCheckout Meta), une fois
  function onFocusCapture(e: React.FocusEvent) {
    if (builderMode || trackedForm.current) return;
    if (!(e.target as HTMLElement).closest?.("form")) return;
    trackedForm.current = true;
    (window as any).lmTrack?.("FORM_START");
    fbq("track", "InitiateCheckout", {
      content_type: "product",
      content_ids: [String(data?.id || "")],
      content_name: String(data?.name || ""),
      value: metaValue(data?.price),
      currency: metaCurrency(data?.content?.currency),
      num_items: 1,
    });
  }

  // Clic sur un bouton WhatsApp
  function onClickCapture(e: React.MouseEvent) {
    if (builderMode) return;
    const a = (e.target as HTMLElement).closest?.("a");
    if (a && /^https:\/\/wa\.me\//.test(a.getAttribute("href") || "")) {
      (window as any).lmTrack?.("WHATSAPP_CLICK");
      fbq("track", "Contact", { content_name: String(data?.name || "") });
    }
  }

  async function submit(e: React.FormEvent<HTMLFormElement>, qty: number) {
    e.preventDefault();
    // Double clic ou réseau lent : un seul envoi à la fois (sinon plusieurs commandes et plusieurs achats Meta)
    if (sending.current) return;
    sending.current = true;
    const form = e.currentTarget;
    const buttons = Array.from(form.querySelectorAll<HTMLButtonElement>("button[type=submit], button:not([type])"));
    buttons.forEach((btn) => (btn.disabled = true));
    try {
      await sendOrder(form, qty);
    } finally {
      sending.current = false;
      buttons.forEach((btn) => (btn.disabled = false));
    }
  }

  async function sendOrder(formEl: HTMLFormElement, qty: number) {
    const f = new FormData(formEl);
    await sendOrderData((k) => f.get(k), qty);
  }

  /** Enregistre la commande (formulaire du template ou landing Gemini) ; renvoie le résultat pour l'afficher. */
  async function sendOrderData(get: (k: string) => unknown, qty: number): Promise<{ ok: boolean; message: string }> {
    setError("");
    (window as any).lmTrack?.("FORM_SUBMIT");
    const f = { get },
      r = await fetch("/api/orders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          slug,
          name: f.get("name"),
          phone: f.get("phone"),
          city: f.get("city"),
          address: f.get("address"),
          quantity: qty,
          // pour l'API Conversions Meta (même visiteur que le Pixel)
          page_url: location.href,
          visitor_id: localStorage.getItem("lm_vid") || undefined,
          utm: savedUtm(),
          ...metaBrowserIds(),
        }),
      });
    if (!r.ok) {
      const x = await r.json().catch(() => ({}));
      const message = x?.error || "تعذر تسجيل الطلب. حاول مرة أخرى.";
      setError(message);
      return { ok: false, message };
    }
    const result = await r.json().catch(() => ({}));
    setSent(true);
    // meta_repeat : même personne qui a déjà commandé il y a peu → pas de nouvel achat pour Meta
    if (result?.order_id && !result?.meta_repeat) {
      const params = {
        content_type: "product",
        content_ids: [String(data?.id || "")],
        content_name: String(data?.name || ""),
        contents: [{ id: String(data?.id || ""), quantity: qty }],
        num_items: qty,
        value: metaValue(result?.total),
        currency: metaCurrency(result?.currency),
      };
      fbq("track", "Lead", params, { eventID: "lead_" + result.order_id });
      // même eventID que l'API Conversions (lib/meta-capi.ts) : Meta ne compte l'achat qu'une fois
      fbq(
        "track",
        "Purchase",
        { ...params, order_id: String(result.order_id) },
        { eventID: purchaseEventId(String(result.order_id)) },
      );
    }
    if (data?.whatsappPhone) {
      const msg = encodeURIComponent(
        "سلام، بغيت نأكد الطلب ديالي:\nالمنتج: " +
          (data?.name || slug) +
          "\nالاسم: " +
          f.get("name") +
          "\nالهاتف: " +
          f.get("phone") +
          "\nالمدينة: " +
          f.get("city") +
          "\nالكمية: " +
          qty +
          "\nالمجموع: " +
          Number(result?.total || 0) +
          " DH",
      );
      window.open("https://wa.me/" + data.whatsappPhone + "?text=" + msg, "_blank");
    }
    return { ok: true, message: "✅ تم تسجيل طلبك بنجاح" };
  }

  // Landing dessinée par Gemini (cadre isolé) : mêmes commandes, statistiques et événements Meta
  async function geminiOrder(o: GeminiOrder) {
    if (sending.current) return { ok: false, message: "…" };
    sending.current = true;
    try {
      return await sendOrderData((k) => (o.fields as any)[k] ?? "", o.qty);
    } finally {
      sending.current = false;
    }
  }

  if (!data) return <div className="lp-loading">{error ? "Page introuvable" : "Chargement..."}</div>;
  if (data.error) return <div className="lp-loading">Page introuvable</div>;

  if (!builderMode && data.content?.render === "gemini" && data.content?.gemini_html)
    return (
      <div className="landing-gemini-runtime">
        {sent ? <div className="v4-runtime-success">✅ تم تسجيل طلبك بنجاح</div> : null}
        <GeminiLanding
          html={String(data.content.gemini_html)}
          title={String(data.name || "")}
          onOrder={geminiOrder}
          onCheckout={() => onFocusCapture({ target: { closest: () => true } } as unknown as React.FocusEvent)}
          onWhatsapp={() => {
            (window as any).lmTrack?.("WHATSAPP_CLICK");
            fbq("track", "Contact", { content_name: String(data?.name || "") });
          }}
        />
      </div>
    );

  const { data: templateData } = toTemplateData(data);
  return (
    <div
      data-preview-viewport={builderMode ? viewportMode : undefined}
      className={"landing-v4-runtime" + (builderMode ? " lpx-builder-runtime" : "")}
      dir={String(data.locale || "").startsWith("ar") ? "rtl" : "ltr"}
      onFocusCapture={onFocusCapture}
      onClickCapture={onClickCapture}
    >
      {sent && !builderMode && <div className="v4-runtime-success">✅ تم تسجيل طلبك بنجاح</div>}
      {error && !builderMode && <div className="v4-runtime-error">{error}</div>}
      <LandingTemplateV4
        data={templateData}
        preview={builderMode}
        builderMode={builderMode}
        onSectionSelect={onSectionSelect}
        onSubmit={submit}
      />
    </div>
  );
}
