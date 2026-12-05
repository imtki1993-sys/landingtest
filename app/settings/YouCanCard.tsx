"use client";
import { useCallback, useEffect, useRef, useState } from "react";

type Connection = {
  status: "connected" | "importing" | "needs_reconnect" | "disconnected";
  store_slug: string | null;
  last_synced_at: string | null;
  last_error: string | null;
  imported_count: number | null;
  skipped_count: number | null;
};

const MESSAGES: Record<string, string> = {
  connected: "Boutique YouCan connectée",
  denied: "Connexion annulée",
  error: "La connexion a échoué, réessayez",
};

const linkStyle = {
  display: "inline-flex",
  alignItems: "center",
  textDecoration: "none",
  marginTop: 8,
} as const;

export default function YouCanCard() {
  const [conn, setConn] = useState<Connection | null>(null),
    [loaded, setLoaded] = useState(false),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [loadError, setLoadError] = useState(false),
    loadedOnce = useRef(false);

  const load = useCallback(async () => {
    let ok = false;
    try {
      const r = await fetch("/api/youcan");
      const x = await r.json();
      if (r.ok) {
        ok = true;
        setConn(x.connection || null);
      }
    } catch {
      // erreur réseau: on garde l'état actuel
    }
    if (ok) loadedOnce.current = true;
    // Seul l'échec du premier chargement s'affiche ; un échec pendant le suivi garde l'état connu.
    setLoadError(!loadedOnce.current);
    setLoaded(true);
  }, []);

  useEffect(() => {
    const url = new URL(window.location.href);
    const q = url.searchParams.get("youcan");
    if (q && MESSAGES[q]) {
      setNotice(MESSAGES[q]);
      url.searchParams.delete("youcan");
      history.replaceState(null, "", url.pathname + url.search + url.hash);
    }
    load();
  }, [load]);

  const importing = conn?.status === "importing";
  useEffect(() => {
    if (!importing) return;
    const id = setInterval(load, 10000);
    return () => clearInterval(id);
  }, [importing, load]);

  async function disconnect() {
    if (!confirm("Déconnecter YouCan ? Les nouvelles commandes ne seront plus importées.")) return;
    setBusy(true);
    try {
      const r = await fetch("/api/youcan", { method: "DELETE" });
      const x = await r.json();
      if (!r.ok) {
        setBusy(false);
        return alert(x.error || "Erreur");
      }
      location.reload();
    } catch {
      setBusy(false);
      alert("Erreur");
    }
  }

  const imported = conn?.imported_count ?? 0,
    skipped = conn?.skipped_count ?? 0,
    counts = (
      <>
        <p>{imported} commandes importées</p>
        {skipped > 0 && <p>{skipped} ignorées</p>}
      </>
    ),
    disconnectButton = (
      <button type="button" className="settings-save" disabled={busy} onClick={disconnect} style={{ marginTop: 8 }}>
        Déconnecter
      </button>
    );

  return (
    <section className="settings-card">
      <h3>YouCan</h3>
      {notice && <p role="status">{notice}</p>}
      {!loaded ? (
        <p>Chargement...</p>
      ) : loadError ? (
        <p>Impossible de charger l&apos;état YouCan.</p>
      ) : !conn || conn.status === "disconnected" ? (
        <>
          <p>Recevez automatiquement les commandes de votre boutique YouCan dans Commandes.</p>
          <a className="settings-save" href="/api/youcan/connect" style={linkStyle}>
            Connecter YouCan
          </a>
        </>
      ) : conn.status === "importing" ? (
        <>
          <p>Import des commandes des 30 derniers jours en cours…</p>
          {counts}
        </>
      ) : conn.status === "needs_reconnect" ? (
        <>
          <p>La connexion a expiré</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <a className="settings-save" href="/api/youcan/connect" style={linkStyle}>
              Reconnecter YouCan
            </a>
            {disconnectButton}
          </div>
        </>
      ) : (
        <>
          <p>Connectée{conn.store_slug ? ` : ${conn.store_slug}` : ""}</p>
          {counts}
          {conn.last_synced_at && (
            <small>
              Dernière synchronisation :{" "}
              {new Date(conn.last_synced_at).toLocaleString("fr-MA", { timeZone: "Africa/Casablanca" })}
            </small>
          )}
          <div>{disconnectButton}</div>
        </>
      )}
      {loaded && !loadError && conn && conn.status !== "disconnected" && conn.last_error && (
        <p>
          <small>{conn.last_error}</small>
        </p>
      )}
    </section>
  );
}
