"use client";
import Link from "next/link";
import SaaSSidebar from "../components/SaaSSidebar";
import SaaSTopbar from "../components/SaaSTopbar";
import { useEffect, useState } from "react";
import YouCanCard from "./YouCanCard";
export default function Settings() {
  const [f, setF] = useState<any>({
      name: "",
      whatsapp_phone: "",
      contact_email: "",
      pixel_id: "",
      locale: "ar-MA",
      timezone: "Africa/Casablanca",
    }),
    [saving, setSaving] = useState(false),
    [i, setI] = useState<any>({
      supabase_url: "",
      vercel_token: "",
      supabase_anon_key: "",
      meta_model_api_key: "",
      meta_capi_token: "",
    }),
    [configured, setConfigured] = useState<any>({});
  useEffect(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then(
        (x) =>
          x.workspace &&
          setF({
            name: x.workspace.name || "",
            whatsapp_phone: x.workspace.settings?.whatsapp_phone || "",
            contact_email: x.workspace.settings?.contact_email || "",
            pixel_id: x.pixel?.is_enabled ? x.pixel.pixel_id : "",
            locale: x.workspace.default_locale || "ar-MA",
            timezone: x.workspace.timezone || "Africa/Casablanca",
          }),
      );
    const t = setTimeout(() => {
      fetch("/api/integrations")
        .then((r) => r.json())
        .then(
          (x) =>
            x.integration &&
            (setConfigured(x.integration),
            setI((v: any) => ({ ...v, supabase_url: x.integration.supabase_url || "" }))),
        )
        .catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, []);
  async function save(e: any) {
    e.preventDefault();
    setSaving(true);
    const r = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(f),
      }),
      x = await r.json();
    setSaving(false);
    alert(r.ok ? "Paramètres enregistrés" : x.error || "Erreur");
  }
  async function saveIntegrations() {
    setSaving(true);
    const r = await fetch("/api/integrations", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(i),
      }),
      x = await r.json();
    setSaving(false);
    if (!r.ok) return alert(x.error || "Erreur");
    alert("Intégrations enregistrées");
    location.reload();
  }
  return (
    <main className="dash-shell has-shared-topbar">
      <SaaSTopbar />
      <SaaSSidebar />
      <section className="dash-content pages-dashboard">
        <header className="dash-header">
          <div>
            <span className="eyebrow">CONFIGURATION</span>
            <h1>Paramètres</h1>
            <p>Configure les valeurs par défaut de LandPro.</p>
          </div>
        </header>
        <form className="settings-grid" onSubmit={save}>
          <section className="settings-card">
            <h3>Boutique</h3>
            <label>
              Nom du workspace
              <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            </label>
            <label>
              WhatsApp
              <input
                placeholder="+212..."
                value={f.whatsapp_phone}
                onChange={(e) => setF({ ...f, whatsapp_phone: e.target.value })}
              />
            </label>
            <label>
              Email de contact
              <input
                type="email"
                placeholder="contact@votredomaine.com"
                value={f.contact_email}
                onChange={(e) => setF({ ...f, contact_email: e.target.value })}
              />
              <small>Les messages envoyés depuis la page Contact de vos Stores seront transmis à cette adresse.</small>
            </label>
            <label>
              Langue
              <select value={f.locale} onChange={(e) => setF({ ...f, locale: e.target.value })}>
                <option value="ar-MA">Darija / Arabe Maroc</option>
                <option value="fr-MA">Français Maroc</option>
                <option value="en">English</option>
              </select>
            </label>
          </section>
          <section className="settings-card">
            <h3>Meta Pixel</h3>
            <p>Ajoute l’identifiant du Pixel Meta utilisé pour le tracking des landing pages.</p>
            <label>
              Pixel ID
              <input
                placeholder="Ex: 123456789012345"
                value={f.pixel_id}
                onChange={(e) => setF({ ...f, pixel_id: e.target.value.replace(/\D/g, "") })}
              />
            </label>
            <small>
              Le token Conversions API ne doit pas être saisi ici. Il sera stocké côté serveur lors de l’intégration
              CAPI.
            </small>
          </section>
          <section className="settings-card">
            <h3>Marché COD</h3>
            <label>
              Pays
              <input value="Maroc" disabled />
            </label>
            <label>
              Devise
              <input value="MAD" disabled />
            </label>
            <label>
              Fuseau horaire
              <input value="Africa/Casablanca" disabled />
            </label>
          </section>
          <section className="settings-card">
            <h3>Intégrations du workspace</h3>
            <p>
              Chaque compte utilise ses propres services. Les clés secrètes ne sont jamais réaffichées après
              enregistrement.
            </p>
            <label>
              VERCEL_TOKEN
              <input
                type="password"
                placeholder={configured.vercel_token ? "Configuré ••••••••" : "Saisir le token Vercel"}
                value={i.vercel_token}
                onChange={(e) => setI({ ...i, vercel_token: e.target.value })}
              />
            </label>
            <label>
              SUPABASE_URL
              <input
                placeholder="https://xxxxx.supabase.co"
                value={i.supabase_url}
                onChange={(e) => setI({ ...i, supabase_url: e.target.value })}
              />
            </label>
            <label>
              SUPABASE_ANON_KEY
              <input
                type="password"
                placeholder={configured.supabase_anon_key ? "Configurée ••••••••" : "Saisir la clé anon/publishable"}
                value={i.supabase_anon_key}
                onChange={(e) => setI({ ...i, supabase_anon_key: e.target.value })}
              />
            </label>
            <label>
              MODEL_API_KEY (Meta Model API)
              <input
                type="password"
                placeholder={configured.meta_model_api_key ? "Configurée ••••••••" : "Saisir la clé Meta Model API"}
                value={i.meta_model_api_key}
                onChange={(e) => setI({ ...i, meta_model_api_key: e.target.value })}
              />
            </label>
            <label>
              Meta Conversions API Token
              <input
                type="password"
                placeholder={configured.meta_capi_token ? "Configuré ••••••••" : "Saisir le token CAPI Meta"}
                value={i.meta_capi_token}
                onChange={(e) => setI({ ...i, meta_capi_token: e.target.value })}
              />
            </label>
            <button type="button" className="settings-save" disabled={saving} onClick={saveIntegrations}>
              Enregistrer les intégrations
            </button>
            <small>
              Pour remplacer une clé, saisis la nouvelle valeur. Laisse le champ vide pour conserver la clé actuelle.
            </small>
          </section>
          <YouCanCard />
          <button className="settings-save" disabled={saving}>
            {saving ? "Enregistrement..." : "Enregistrer les paramètres"}
          </button>
        </form>
      </section>
    </main>
  );
}
