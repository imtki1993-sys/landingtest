"use client";
import Link from "next/link";
import SaaSSidebar from "../components/SaaSSidebar";
import SaaSTopbar from "../components/SaaSTopbar";
import { useEffect, useMemo, useState } from "react";
import { readPage, writePage } from "../../lib/page-cache";
import { orderStage, type OrderStage } from "@landpro/shared/order-stage";
export default function Orders() {
  const [orders, setOrders] = useState<any[]>([]),
    [serverKpi, setServerKpi] = useState<any>(null),
    [loading, setLoading] = useState(true),
    [manualOpen, setManualOpen] = useState(false),
    [manualBusy, setManualBusy] = useState(false),
    [manualForm, setManualForm] = useState<any>({
      mode: "manual",
      name: "",
      phone: "",
      city: "",
      address: "",
      quantity: 1,
      unit_price: 0,
      shipping_price: 0,
      tracking_number: "",
      notes: "",
    }),
    [q, setQ] = useState(""),
    [statusFilter, setStatusFilter] = useState("ALL"),
    [landingFilter, setLandingFilter] = useState("ALL"),
    [selected, setSelected] = useState<any>(null),
    [view, setView] = useState<"table" | "kanban">("table"),
    [editingClient, setEditingClient] = useState(false),
    [clientForm, setClientForm] = useState<any>({}),
    [carriers, setCarriers] = useState<any[]>([]),
    [shippingForm, setShippingForm] = useState<any>({}),
    [ozonInfo, setOzonInfo] = useState<any>(null),
    [ozonBusy, setOzonBusy] = useState(false),
    [ozonCities, setOzonCities] = useState<any[]>([]),
    [ozonForm, setOzonForm] = useState<any>({
      city_id: "",
      city_name: "",
      parcel_stock: 0,
      parcel_open: 1,
      parcel_fragile: 0,
      note: "",
    }),
    [selectedIds, setSelectedIds] = useState<string[]>([]),
    [productFilter, setProductFilter] = useState("ALL"),
    [cityFilter, setCityFilter] = useState("ALL"),
    [dateFrom, setDateFrom] = useState(""),
    [dateTo, setDateTo] = useState(""),
    [orderHistory, setOrderHistory] = useState<any[]>([]),
    [citySearch, setCitySearch] = useState<Record<string, string>>({}),
    [quickFilter, setQuickFilter] = useState("ALL"),
    [orderCursor, setOrderCursor] = useState<string | null>(null),
    [hasMoreOrders, setHasMoreOrders] = useState(false),
    [pageSize, setPageSize] = useState(20),
    [me, setMe] = useState<{ role: string; name: string } | null>(null),
    [team, setTeam] = useState<any[]>([]),
    [assignTo, setAssignTo] = useState(""),
    [page, setPage] = useState(1);
  const [cachedRole, setCachedRole] = useState<string | null>(null);
  useEffect(() => {
    try {
      setCachedRole(sessionStorage.getItem("lp_role"));
    } catch {}
  }, []);
  const role = me?.role ?? (cachedRole === "agent" ? "agent" : cachedRole ? "owner" : null);
  const isAgent = role === "agent",
    // Boutons du propriétaire : seulement une fois le rôle connu (jamais d'éclair chez un agent)
    ownerUI = role !== null && !isAgent;
  useEffect(() => {
    // L'équipe est demandée en même temps que le rôle (refusée aux agents, sans effet pour eux)
    const teamP = fetch("/api/team", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { agents: [] }))
      .catch(() => ({ agents: [] }));
    fetch("/api/team/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then(async (x) => {
        setMe(x);
        if (x && x.role !== "agent") {
          const t = await teamP;
          setTeam((t.agents || []).filter((a: any) => a.active));
        }
      })
      .catch(() => setMe(null));
  }, []);
  async function bulkAssign() {
    if (!selectedIds.length) return;
    const r = await fetch("/api/orders/assign", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ order_ids: selectedIds, agent_id: assignTo === "none" ? null : assignTo }),
      }),
      x = await r.json().catch(() => ({}));
    if (!r.ok) return alert(x.error || "Attribution impossible");
    const agent = team.find((a) => a.id === assignTo);
    setOrders((list) =>
      list.map((o) =>
        selectedIds.includes(o.id)
          ? {
              ...o,
              assigned_to: agent?.id || null,
              agent: agent ? { id: agent.id, name: agent.full_name || agent.email } : null,
            }
          : o,
      ),
    );
    setSelectedIds([]);
    setAssignTo("");
  }
  async function loadMoreOrders() {
    if (!orderCursor) return;
    const r = await fetch("/api/orders?cursor=" + encodeURIComponent(orderCursor), { cache: "no-store" }),
      x = await r.json();
    setOrders((v) => [...v, ...(x.orders || [])]);
    setOrderCursor(x.pagination?.nextCursor || null);
    setHasMoreOrders(!!x.pagination?.hasMore);
  }
  useEffect(() => {
    const cached = readPage("orders");
    if (cached) {
      setOrders(cached.orders || []);
      setServerKpi(cached.kpis || null);
      setLoading(false);
    }
    fetch("/api/orders", { cache: "no-store" })
      .then((r) => r.json())
      .then((x) => {
        if (Array.isArray(x.orders) && !x.error) writePage("orders", { orders: x.orders, kpis: x.kpis || null });
        setOrders(x.orders || []);
        setServerKpi(x.kpis || null);
        setOrderCursor(x.pagination?.nextCursor || null);
        setHasMoreOrders(!!x.pagination?.hasMore);
      })
      .finally(() => setLoading(false));
    const t = setTimeout(() => {
      fetch("/api/delivery-companies", { cache: "no-store" })
        .then((r) => r.json())
        .then((x) => setCarriers(x.companies || []))
        .catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, []);
  const landings = useMemo(
    () =>
      Array.from(new Map(orders.filter((o) => o.landing?.name).map((o) => [o.landing_page_id, o.landing])).entries()),
    [orders],
  );
  // boutiques (dont le site Derb Omar) : filtrables comme les landings
  const shops = useMemo(
    () => Array.from(new Map(orders.filter((o) => o.store?.name).map((o) => [o.store_id, o.store])).entries()),
    [orders],
  );
  const products = useMemo(
      () => Array.from(new Map(orders.filter((o) => o.product?.name).map((o) => [o.product_id, o.product])).entries()),
      [orders],
    ),
    cities = useMemo(() => Array.from(new Set(orders.map((o) => o.lead?.city_name).filter(Boolean))).sort(), [orders]);
  const quickMatch = (o: any) =>
    quickFilter === "ALL" ||
    (quickFilter === "NEW" && o.lead?.status === "NEW") ||
    (quickFilter === "CALL" && ["CONTACTED", "NO_ANSWER", "CALL_BACK"].includes(o.lead?.status)) ||
    (quickFilter === "CONFIRMED" && o.lead?.status === "CONFIRMED" && !o.tracking_number) ||
    (quickFilter === "SENT" &&
      !!o.tracking_number &&
      ["PENDING", "PICKED_UP", "IN_TRANSIT"].includes(o.shipment_status)) ||
    (quickFilter === "OUT" && o.shipment_status === "OUT_FOR_DELIVERY") ||
    (quickFilter === "DELIVERED" && o.shipment_status === "DELIVERED") ||
    (quickFilter === "RETURN" && ["FAILED", "RETURNING", "RETURNED", "CANCELLED"].includes(o.shipment_status)) ||
    (quickFilter === "CHECK" && ["blocked", "duplicate", "risky"].includes(o.risk?.level));
  // filtres de la barre (recherche, statut, landing, produit, ville, dates), sans l'onglet choisi
  const baseFiltered = useMemo(
    () =>
      orders.filter(
        (o) =>
          [
            o.order_number,
            o.lead?.full_name,
            o.lead?.phone_raw,
            o.lead?.city_name,
            o.product?.name,
            o.landing?.name,
            o.tracking_number,
          ]
            .join(" ")
            .toLowerCase()
            .includes(q.toLowerCase()) &&
          (statusFilter === "ALL" || o.shipment_status === statusFilter) &&
          (landingFilter === "ALL" ||
            (landingFilter.startsWith("store:")
              ? o.store_id === landingFilter.slice(6)
              : o.landing_page_id === landingFilter)) &&
          (productFilter === "ALL" || o.product_id === productFilter) &&
          (cityFilter === "ALL" || o.lead?.city_name === cityFilter) &&
          (!dateFrom || o.created_at.slice(0, 10) >= dateFrom) &&
          (!dateTo || o.created_at.slice(0, 10) <= dateTo),
      ),
    [orders, q, statusFilter, landingFilter, productFilter, cityFilter, dateFrom, dateTo],
  );
  const filtered = useMemo(() => baseFiltered.filter(quickMatch), [baseFiltered, quickFilter]);
  useEffect(() => {
    setPage(1);
  }, [pageSize, q, statusFilter, landingFilter, productFilter, cityFilter, dateFrom, dateTo, quickFilter]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize)),
    safePage = Math.min(page, totalPages),
    pagedFiltered = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
  // Une commande = une seule colonne (lib/order-stage.ts)
  const stages: { id: OrderStage; label: string; match: (o: any) => boolean }[] = (
    [
      ["NEW", "Nouveau"],
      ["CONTACTED", "À appeler"],
      ["CONFIRMED", "Confirmé"],
      ["SHIPPED", "Expédié"],
      ["DELIVERED", "Livré"],
      ["RETURNED", "Retour"],
    ] as [OrderStage, string][]
  ).map(([id, label]) => ({ id, label, match: (o: any) => orderStage(o) === id }));
  // Compteurs : ceux du serveur (TOUTES les commandes, sur la période choisie) quand seuls les filtres de date
  // sont utilisés ; sinon, calculés sur les commandes chargées qui correspondent aux filtres.
  const extraFilters =
    !!q.trim() || statusFilter !== "ALL" || landingFilter !== "ALL" || productFilter !== "ALL" || cityFilter !== "ALL";
  const kpiSource = baseFiltered,
    local = {
      NEW: kpiSource.filter((o) => o.lead?.status === "NEW").length,
      CALL: kpiSource.filter((o) => ["CONTACTED", "NO_ANSWER", "CALL_BACK"].includes(o.lead?.status)).length,
      CONFIRMED: kpiSource.filter((o) => o.lead?.status === "CONFIRMED").length,
      SENT: kpiSource.filter(
        (o) => o.tracking_number && ["PENDING", "PICKED_UP", "IN_TRANSIT"].includes(o.shipment_status),
      ).length,
      OUT: kpiSource.filter((o) => o.shipment_status === "OUT_FOR_DELIVERY").length,
      DELIVERED: kpiSource.filter((o) => o.shipment_status === "DELIVERED").length,
      RETURN: kpiSource.filter((o) => ["FAILED", "RETURNING", "RETURNED", "CANCELLED"].includes(o.shipment_status))
        .length,
      REVENUE: kpiSource
        .filter((o) => o.shipment_status === "DELIVERED")
        .reduce((sum, o) => sum + Number(o.total || 0), 0),
      TOTAL: kpiSource.length,
    },
    kpi =
      serverKpi && !extraFilters
        ? {
            NEW: Number(serverKpi.new || 0),
            CALL: Number(serverKpi.call || 0),
            CONFIRMED: Number(serverKpi.confirmed || 0),
            SENT: Number(serverKpi.sent || 0),
            OUT: Number(serverKpi.out || 0),
            DELIVERED: Number(serverKpi.delivered || 0),
            RETURN: Number(serverKpi.returns || 0),
            REVENUE: Number(serverKpi.deliveredRevenue || 0),
            TOTAL: Number(serverKpi.total || 0),
          }
        : local;
  useEffect(() => {
    const p = new URLSearchParams();
    p.set("kpiOnly", "1");
    if (dateFrom) p.set("dateFrom", dateFrom);
    if (dateTo) p.set("dateTo", dateTo);
    const timer = setTimeout(() => {
      fetch("/api/orders?" + p.toString(), { cache: "no-store" })
        .then((r) => r.json())
        .then((x) => setServerKpi(x.kpis || null))
        .catch(() => {});
    }, 150);
    return () => clearTimeout(timer);
  }, [dateFrom, dateTo]);
  useEffect(() => {
    const closeMenus = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest(".order-action-menu")) return;
      document
        .querySelectorAll<HTMLDetailsElement>(".order-action-menu[open]")
        .forEach((el) => el.removeAttribute("open"));
    };
    document.addEventListener("click", closeMenus);
    return () => document.removeEventListener("click", closeMenus);
  }, []);
  async function status(o: any, v: string) {
    await fetch("/api/orders/" + o.id, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ shipment_status: v }),
    });
    const r = await fetch("/api/orders", { cache: "no-store" }),
      x = await r.json();
    setOrders(x.orders || []);
  }
  async function syncLeadAndShipment(o: any, v: string) {
    await leadStatus(o, v);
  }
  async function leadStatus(o: any, v: string) {
    let callback_at: string | undefined;
    if (v === "CALL_BACK") {
      const d = new Date(Date.now() + 2 * 3600 * 1000);
      const def = d.toLocaleString("sv-SE", { timeZone: "Africa/Casablanca" }).slice(0, 16);
      const when = prompt("Rappeler quand ? (AAAA-MM-JJ HH:MM, heure du Maroc)", def);
      if (when === null) return;
      const t = new Date(when.trim().replace(" ", "T") + ":00+01:00");
      if (!isNaN(t.getTime())) callback_at = t.toISOString();
    }
    const r = await fetch("/api/leads/" + o.lead_id, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: v, callback_at }),
      }),
      x = await r.json();
    if (!r.ok) return alert(x.error || "Modification impossible");
    const counted = ["CONTACTED", "NO_ANSWER", "CALL_BACK", "CONFIRMED", "CANCELLED"].includes(v);
    const patchLead = (l: any) => ({
      ...l,
      status: x.status,
      call_attempts: counted ? Number(l?.call_attempts || 0) + 1 : l?.call_attempts,
      callback_at: v === "CALL_BACK" ? callback_at || null : counted ? null : l?.callback_at,
    });
    setOrders((a) => a.map((z) => (z.id === o.id ? { ...z, lead: patchLead(z.lead) } : z)));
    setSelected((s: any) => (s?.id === o.id ? { ...s, lead: patchLead(s.lead) } : s));
  }
  async function saveShipping(o: any) {
    const r = await fetch("/api/orders/" + o.id, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(shippingForm),
      }),
      x = await r.json();
    if (!r.ok) return alert(x.error || "Expédition impossible");
    const carrier = carriers.find((a) => a.id === x.delivery_company_id) || null;
    setOrders((a) => a.map((z) => (z.id === o.id ? { ...z, ...x, delivery_company: carrier } : z)));
    setSelected((s: any) => (s?.id === o.id ? { ...s, ...x, delivery_company: carrier } : s));
    alert("Informations de livraison enregistrées");
  }
  async function loadOzonCities(carrierId: string) {
    if (!carrierId) return;
    setOzonBusy(true);
    const r = await fetch("/api/delivery-companies/" + carrierId + "/ozon-test", { cache: "no-store" }),
      x = await r.json();
    setOzonBusy(false);
    if (!r.ok) {
      const d = x?.details;
      const detail = d ? (typeof d === "string" ? d : JSON.stringify(d, null, 2)) : "Aucun détail retourné";
      return alert((x.error || "Impossible de charger les villes Ozon") + "\n\nDÉTAIL TECHNIQUE:\n" + detail);
    }
    const rows = Array.isArray(x.cities) ? x.cities : [];
    setOzonCities(rows);
    if (!rows.length) alert("Ozon répond correctement, mais aucune ville exploitable n’a été trouvée dans sa réponse.");
  }
  async function sendToOzon(o: any) {
    const carrier = carriers.find((a) => a.code === "OZON_EXPRESS");
    if (!carrier) return alert("Active Ozon Express dans Livraison.");
    if (!ozonForm.city_id) {
      if (selected?.id !== o.id) {
        setSelected(o);
        setShippingForm({
          delivery_company_id: o.delivery_company_id || "",
          tracking_number: o.tracking_number || "",
          shipment_status: o.shipment_status || "PENDING",
        });
      }
      if (!ozonCities.length) await loadOzonCities(carrier.id);
      return alert("Choisis la ville exacte Ozon dans la liste, puis clique sur « Envoyer à Ozon ».");
    }
    setOzonBusy(true);
    const r = await fetch("/api/orders/" + o.id + "/ozon", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(ozonForm),
      }),
      x = await r.json();
    setOzonBusy(false);
    if (!r.ok) {
      const d = x?.details;
      const detail = d ? (typeof d === "string" ? d : JSON.stringify(d, null, 2)) : "Aucun détail retourné";
      return alert((x.error || "Envoi Ozon impossible") + "\n\nRÉPONSE OZON:\n" + detail);
    }
    setShippingForm((v: any) => ({
      ...v,
      delivery_company_id: carrier.id,
      tracking_number: x.tracking_number,
      shipment_status: "PENDING",
    }));
    setSelected((v: any) =>
      v?.id === o.id
        ? {
            ...v,
            delivery_company_id: carrier.id,
            delivery_company: carrier,
            tracking_number: x.tracking_number,
            shipment_status: "PENDING",
          }
        : v,
    );
    setOrders((v) =>
      v.map((z) =>
        z.id === o.id
          ? {
              ...z,
              delivery_company_id: carrier.id,
              delivery_company: carrier,
              tracking_number: x.tracking_number,
              shipment_status: "PENDING",
            }
          : z,
      ),
    );
    alert("Colis Ozon créé : " + x.tracking_number);
  }
  async function refreshOzon(o: any) {
    setOzonBusy(true);
    setOzonInfo(null);
    const r = await fetch("/api/orders/" + o.id + "/ozon-info", { method: "POST" }),
      x = await r.json();
    setOzonBusy(false);
    if (!r.ok) {
      const d = x?.details;
      return alert(
        (x.error || "Impossible de récupérer le colis Ozon") + (d ? "\n\n" + JSON.stringify(d, null, 2) : ""),
      );
    }
    setOzonInfo(x.parcel);
    setShippingForm((v: any) => ({ ...v, shipment_status: x.shipment_status || v.shipment_status }));
    setSelected((v: any) => ({ ...v, shipment_status: x.shipment_status || v.shipment_status }));
    setOrders((v) =>
      v.map((z) => (z.id === o.id ? { ...z, shipment_status: x.shipment_status || z.shipment_status } : z)),
    );
    alert(
      "RÉPONSE OZON PARCEL-INFO :\n\n" +
        JSON.stringify(x.parcel, null, 2) +
        "\n\nStatut détecté : " +
        (x.ozon_status || "AUCUN") +
        "\nStatut LandPro : " +
        (x.shipment_status || "PENDING"),
    );
  }
  function startClientEdit(o: any) {
    setClientForm({
      full_name: o.lead?.full_name || "",
      phone: o.lead?.phone_raw || "",
      city_name: o.lead?.city_name || "",
      address: o.lead?.address || "",
    });
    setEditingClient(true);
  }
  async function saveClient(o: any) {
    const r = await fetch("/api/leads/" + o.lead_id, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(clientForm),
      }),
      x = await r.json();
    if (!r.ok) return alert(x.error || "Modification impossible");
    setOrders((a) => a.map((z) => (z.id === o.id ? { ...z, lead: { ...z.lead, ...x } } : z)));
    setSelected((s: any) => (s?.id === o.id ? { ...s, lead: { ...s.lead, ...x } } : s));
    setEditingClient(false);
  }
  async function saveNotes(o: any, notes: string) {
    const r = await fetch("/api/leads/" + o.lead_id, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ notes }),
      }),
      x = await r.json();
    if (!r.ok) return alert(x.error || "Notes impossibles");
    setOrders((a) => a.map((z) => (z.id === o.id ? { ...z, lead: { ...z.lead, notes: x.notes } } : z)));
    setSelected((s: any) => (s?.id === o.id ? { ...s, lead: { ...s.lead, notes: x.notes } } : s));
  }
  async function createManual() {
    if (!manualForm.name || !manualForm.phone) return alert("Nom et téléphone requis.");
    if (manualForm.mode === "ozon" && !manualForm.tracking_number) return alert("Tracking Ozon requis.");
    setManualBusy(true);
    const r = await fetch("/api/orders/manual", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(manualForm),
      }),
      x = await r.json();
    setManualBusy(false);
    if (!r.ok) return alert(x.error || "Création impossible");
    const rr = await fetch("/api/orders", { cache: "no-store" }),
      xx = await rr.json();
    setOrders(xx.orders || []);
    setManualOpen(false);
    alert("Commande créée : " + x.order_number);
  }
  const toCheck = orders.filter((o) => ["blocked", "duplicate", "risky"].includes(o.risk?.level)).length;
  /** Message WhatsApp de confirmation pré-rempli (le marchand n'a plus qu'à l'envoyer). */
  function confirmLink(o: any) {
    const phone = String(o.lead?.phone_e164 || "").replace(/\D/g, "");
    if (!phone) return "";
    const msg =
      `Salam ${o.lead?.full_name || ""} 👋\n` +
      `Merci pour votre commande ${o.order_number || ""} : ${o.product?.name || "votre produit"} × ${o.quantity || 1}, ` +
      `total ${Number(o.total || 0)} DH, paiement à la livraison.\n` +
      `Vous confirmez la livraison à ${o.lead?.city_name || "votre ville"}${o.lead?.address ? ", " + o.lead.address : ""} ? ` +
      `Répondez OUI pour confirmer.`;
    return "https://wa.me/" + phone + "?text=" + encodeURIComponent(msg);
  }
  async function toggleBlock(o: any) {
    const phone = o.lead?.phone_e164;
    if (!phone) return;
    const blocked = o.risk?.level === "blocked";
    let reason = "";
    if (!blocked) {
      const r = prompt(
        "Bloquer " +
          (o.lead?.phone_raw || phone) +
          " ?\nSes prochaines commandes seront annulées automatiquement.\nRaison (facultatif) :",
        "Refuse les colis",
      );
      if (r === null) return;
      reason = r;
    }
    const res = await fetch(
      "/api/blacklist" + (blocked ? "?phone=" + encodeURIComponent(phone) : ""),
      blocked
        ? { method: "DELETE" }
        : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ phone, reason }) },
    );
    const x = await res.json().catch(() => ({}));
    if (!res.ok) return alert(x.error || "Action impossible");
    const rr = await fetch("/api/orders", { cache: "no-store" }),
      xx = await rr.json();
    setOrders(xx.orders || []);
  }
  async function remove(o: any) {
    if (!confirm("Supprimer la commande " + o.order_number + " ?")) return;
    const r = await fetch("/api/orders/" + o.id, { method: "DELETE" });
    if (r.ok) setOrders((x) => x.filter((a) => a.id !== o.id));
    else alert("Suppression impossible");
  }
  async function loadHistory(id: string) {
    try {
      const r = await fetch("/api/orders/" + id + "/history", { cache: "no-store" }),
        x = await r.json();
      setOrderHistory(x.history || []);
    } catch {
      setOrderHistory([]);
    }
  }
  function openDetails(o: any) {
    setSelected(o);
    setShippingForm({
      delivery_company_id: o.delivery_company_id || "",
      tracking_number: o.tracking_number || "",
      shipment_status: o.shipment_status || "PENDING",
    });
    loadHistory(o.id);
  }
  async function bulkConfirm() {
    if (!selectedIds.length) return alert("Sélectionne des commandes.");
    const r = await fetch("/api/orders/bulk", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "CONFIRM", ids: selectedIds }),
      }),
      x = await r.json();
    if (!r.ok) return alert(x.error || "Action impossible");
    setOrders((v) =>
      v.map((o) => (selectedIds.includes(o.id) ? { ...o, lead: { ...o.lead, status: "CONFIRMED" } } : o)),
    );
    alert(x.updated + " commande(s) confirmée(s)");
  }
  async function saveOzonCity(o: any, cityId: string) {
    const city = ozonCities.find((x: any) => String(x.id ?? x.ID ?? x.CITY_ID ?? x.city_id) === cityId),
      name = city?.name ?? city?.NAME ?? city?.CITY_NAME ?? city?.city_name ?? "";
    const r = await fetch("/api/orders/" + o.id, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ carrier_city_id: cityId, carrier_city_name: name }),
    });
    if (r.ok)
      setOrders((v) => v.map((z) => (z.id === o.id ? { ...z, carrier_city_id: cityId, carrier_city_name: name } : z)));
  }
  async function bulkSendOzon() {
    const rows = orders.filter(
      (o) => selectedIds.includes(o.id) && o.lead?.status === "CONFIRMED" && !o.tracking_number,
    );
    if (!rows.length) return alert("Sélectionne des commandes confirmées non envoyées.");
    const missing = rows.filter((o) => !o.carrier_city_id);
    if (missing.length)
      return alert(
        missing.length +
          " commande(s) n’ont pas encore de ville Ozon exacte. Charge les villes Ozon puis sélectionne la ville dans le tableau.",
      );
    if (!confirm("Envoyer " + rows.length + " commande(s) à Ozon ?")) return;
    setOzonBusy(true);
    let ok = 0;
    const failures: any[] = [];
    for (const o of rows) {
      try {
        const r = await fetch("/api/orders/" + o.id + "/ozon", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              city_id: o.carrier_city_id,
              city_name: o.carrier_city_name,
              parcel_stock: 0,
              parcel_open: 1,
              parcel_fragile: 0,
            }),
          }),
          x = await r.json().catch(() => ({}));
        if (r.ok) ok++;
        else
          failures.push({
            order: o.order_number || o.id,
            error: x.error || "Erreur HTTP " + r.status,
            details: x.details,
          });
      } catch (e: any) {
        failures.push({ order: o.order_number || o.id, error: e?.message || "Erreur réseau" });
      }
    }
    setOzonBusy(false);
    const rr = await fetch("/api/orders", { cache: "no-store" }),
      xx = await rr.json();
    setOrders(xx.orders || []);
    if (!failures.length) {
      setSelectedIds([]);
      return alert("Ozon : " + ok + " commande(s) envoyée(s) avec succès.");
    }
    const msg = failures
      .map(
        (f: any) =>
          "• " +
          f.order +
          " : " +
          f.error +
          (f.details ? " — " + (typeof f.details === "string" ? f.details : JSON.stringify(f.details)) : ""),
      )
      .join("\n\n");
    alert("Ozon : " + ok + " envoyée(s), " + failures.length + " échec(s).\n\nDétail des erreurs :\n\n" + msg);
  }
  async function syncTracking(o: any) {
    if (!o.tracking_number) return;
    setOzonBusy(true);
    try {
      const r = await fetch("/api/orders/" + o.id + "/ozon-info", { method: "POST" }),
        x = await r.json();
      if (!r.ok) return alert(x.error || "Synchronisation impossible");
      setOrders((v) =>
        v.map((z) => (z.id === o.id ? { ...z, shipment_status: x.shipment_status || z.shipment_status } : z)),
      );
      if (selected?.id === o.id) {
        setSelected((v: any) => ({ ...v, shipment_status: x.shipment_status || v.shipment_status }));
        loadHistory(o.id);
      }
    } finally {
      setOzonBusy(false);
    }
  }
  function operationalAlert(o: any) {
    if (!String(o.lead?.address || "").trim()) return { level: "danger", label: "Adresse manquante" };
    if (["FAILED"].includes(o.shipment_status)) return { level: "danger", label: "Échec livraison" };
    if (["RETURNING", "RETURNED"].includes(o.shipment_status))
      return { level: "warn", label: o.shipment_status === "RETURNING" ? "Retour en cours" : "Retournée" };
    if (o.shipment_status === "CANCELLED") return { level: "warn", label: "Annulée" };
    if (o.lead?.status === "CONFIRMED" && !o.tracking_number && !o.carrier_city_id)
      return { level: "warn", label: "Ville Ozon requise" };
    if (o.lead?.status === "CONFIRMED" && !o.tracking_number) return { level: "info", label: "À envoyer Ozon" };
    return null;
  }
  function historyLabel(s: string) {
    const m: any = {
      NEW: "Nouvelle",
      LEAD_NEW: "Nouvelle",
      LEAD_CONTACTED: "Contactée",
      LEAD_CONFIRMED: "Confirmée",
      LEAD_NO_ANSWER: "Pas de réponse",
      LEAD_CALL_BACK: "À rappeler",
      LEAD_CANCELLED: "Annulée",
      OZON_CITY: "Ville Ozon choisie",
      TRACKING: "Tracking enregistré",
      PENDING: "Envoyée / en attente",
      PICKED_UP: "Ramassée",
      IN_TRANSIT: "En transit",
      OUT_FOR_DELIVERY: "En livraison",
      DELIVERED: "Livrée",
      FAILED: "Échec livraison",
      RETURNING: "Retour en cours",
      RETURNED: "Retournée",
      CANCELLED: "Annulée",
      ERROR: "Erreur Ozon",
    };
    return m[s] || s.replaceAll("_", " ");
  }
  function exportCsv() {
    const rows = filtered,
      esc = (v: any) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
    const head = [
        "Commande",
        "Date",
        "Client",
        "Téléphone",
        "Ville",
        "Produit",
        "Landing",
        "Quantité",
        "Total",
        "Confirmation",
        "Livraison",
        "Tracking",
      ],
      lines = [
        head.map(esc).join(";"),
        ...rows.map((o) =>
          [
            o.order_number,
            o.created_at,
            o.lead?.full_name,
            o.lead?.phone_raw,
            o.lead?.city_name,
            o.product?.name,
            o.landing?.name,
            o.quantity,
            o.total,
            o.lead?.status,
            o.shipment_status,
            o.tracking_number,
          ]
            .map(esc)
            .join(";"),
        ),
      ];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + lines.join("\n")], { type: "text/csv;charset=utf-8" }));
    a.download = "commandes-" + new Date().toISOString().slice(0, 10) + ".csv";
    a.click();
    URL.revokeObjectURL(a.href);
  }
  return (
    <main className="dash-shell has-shared-topbar">
      <SaaSTopbar />
      <SaaSSidebar />
      <section className="dash-content orders-dashboard">
        <header className="dash-header orders-page-head">
          <div>
            <span className="eyebrow">LANDPRO</span>
            <h1>{isAgent ? "Mes commandes à confirmer" : "Commandes COD"}</h1>
            <p>Gère et suis toutes vos commandes en un seul endroit.</p>
          </div>
          {/* Emplacement toujours présent : sans lui, l'en-tête se décale pour un agent */}
          <div className="orders-page-head-actions">
            {ownerUI && (
              <button className="primary orders-add-btn orders-add-btn-v2" onClick={() => setManualOpen(true)}>
                + Ajouter une commande
              </button>
            )}
          </div>
        </header>
        <div className="orders-status-tabs">
          <button className={quickFilter === "ALL" ? "active" : ""} onClick={() => setQuickFilter("ALL")}>
            Toutes <b>{kpi.TOTAL}</b>
          </button>
          {[
            ["NEW", "Nouvelles", kpi.NEW],
            ["CALL", "À appeler", kpi.CALL],
            ["CONFIRMED", "Confirmées", kpi.CONFIRMED],
            ["SENT", "Envoyées", kpi.SENT],
            ["OUT", "En livraison", kpi.OUT],
            ["DELIVERED", "Livrées", kpi.DELIVERED],
            ["RETURN", "Retours", kpi.RETURN],
            ["CHECK", "À vérifier", toCheck],
          ].map(([id, label, value]: any) => (
            <button key={id} className={quickFilter === id ? "active" : ""} onClick={() => setQuickFilter(id)}>
              {label} <b>{value}</b>
            </button>
          ))}
        </div>
        <div className="orders-summary-strip orders-summary-v2">
          <span>
            <i>▣</i>
            <div>
              <small>Commandes</small>
              <b>{kpi.TOTAL}</b>
            </div>
          </span>
          <span>
            <i>✓</i>
            <div>
              <small>Confirmées</small>
              <b>{kpi.CONFIRMED}</b>
            </div>
          </span>
          <span>
            <i>▤</i>
            <div>
              <small>Livrées</small>
              <b>{kpi.DELIVERED}</b>
            </div>
          </span>
          <span>
            <i>▦</i>
            <div>
              <small>En livraison</small>
              <b>{kpi.OUT}</b>
            </div>
          </span>
          <span>
            <i>↶</i>
            <div>
              <small>Retours</small>
              <b>{kpi.RETURN}</b>
            </div>
          </span>
          <span className="revenue">
            <i>◉</i>
            <div>
              <small>CA livré</small>
              <b>{kpi.REVENUE.toLocaleString("fr-MA")} MAD</b>
            </div>
          </span>
        </div>
        <div className="orders-panel orders-ref-panel">
          <div className="orders-sticky-command">
            <div className="orders-ref-filters">
              <div className="orders-search">
                <span>⌕</span>
                <input
                  placeholder="Rechercher par commande, client, téléphone, ville, produit..."
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
              </div>
              <div className="orders-date-range">
                <input
                  aria-label="Date début"
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                />
                <span>→</span>
                <input aria-label="Date fin" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
              </div>
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="ALL">Tous les statuts</option>
                <option value="PENDING">En attente</option>
                <option value="IN_TRANSIT">En transit</option>
                <option value="OUT_FOR_DELIVERY">En livraison</option>
                <option value="DELIVERED">Livrée</option>
                <option value="RETURNED">Retournée</option>
                <option value="CANCELLED">Annulée</option>
              </select>
              <select value={landingFilter} onChange={(e) => setLandingFilter(e.target.value)}>
                <option value="ALL">Toutes les landings et boutiques</option>
                {landings.map(([id, l]: any) => (
                  <option key={id} value={id}>
                    {l.name}
                  </option>
                ))}
                {shops.map(([id, st]: any) => (
                  <option key={"store:" + id} value={"store:" + id}>
                    {st.sourcing ? "Site Derb Omar · " : "Boutique · "}
                    {st.name}
                  </option>
                ))}
              </select>
              <select value={productFilter} onChange={(e) => setProductFilter(e.target.value)}>
                <option value="ALL">Tous les produits</option>
                {products.map(([id, p]: any) => (
                  <option key={id} value={id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <select value={cityFilter} onChange={(e) => setCityFilter(e.target.value)}>
                <option value="ALL">Toutes les villes</option>
                {cities.map((v: any) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="orders-reset-filters"
                onClick={() => {
                  setQ("");
                  setStatusFilter("ALL");
                  setLandingFilter("ALL");
                  setProductFilter("ALL");
                  setCityFilter("ALL");
                  setDateFrom("");
                  setDateTo("");
                }}
              >
                ↻ Réinitialiser
              </button>
            </div>
            <div className="orders-bulkbar orders-ref-actions">
              <div className="orders-bulk-select">
                <input
                  type="checkbox"
                  aria-label="Sélectionner tout"
                  checked={filtered.length > 0 && selectedIds.length === filtered.length}
                  onChange={(e) => setSelectedIds(e.target.checked ? filtered.map((o) => o.id) : [])}
                />
                <strong>{selectedIds.length} sélectionnée(s)</strong>
              </div>
              {ownerUI && (
                <div className="orders-bulk-actions">
                  {team.length > 0 && (
                    <span className="orders-assign">
                      <select value={assignTo} onChange={(e) => setAssignTo(e.target.value)}>
                        <option value="">Attribuer à…</option>
                        {team.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.full_name || a.email}
                          </option>
                        ))}
                        <option value="none">Personne (retirer)</option>
                      </select>
                      <button onClick={bulkAssign} disabled={!selectedIds.length || !assignTo}>
                        Attribuer ({selectedIds.length})
                      </button>
                    </span>
                  )}
                  <button className="primary confirm-bulk" onClick={bulkConfirm} disabled={!selectedIds.length}>
                    ✓ Confirmer ({selectedIds.length})
                  </button>
                  <button
                    className="primary ozon-bulk"
                    onClick={bulkSendOzon}
                    disabled={!selectedIds.length || ozonBusy}
                  >
                    ▣ Envoyer Ozon ({selectedIds.length})
                  </button>
                  <button
                    onClick={() => {
                      const oz = carriers.find((a) => a.code === "OZON_EXPRESS");
                      if (oz) loadOzonCities(oz.id);
                    }}
                  >
                    ⌖ Villes Ozon
                  </button>
                  <button onClick={exportCsv}>↓ CSV</button>
                  <button className="danger-bulk" disabled={!selectedIds.length}>
                    ♜ Supprimer ({selectedIds.length})
                  </button>
                </div>
              )}
              <div className="orders-ref-view">
                <label>
                  Afficher{" "}
                  <select value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))}>
                    <option value={10}>10</option>
                    <option value={20}>20</option>
                    <option value={50}>50</option>
                  </select>
                </label>
                <div className="orders-view-toggle">
                  <button className={view === "table" ? "active" : ""} onClick={() => setView("table")}>
                    ▦ Tableau
                  </button>
                  <button className={view === "kanban" ? "active" : ""} onClick={() => setView("kanban")}>
                    ☷ Kanban
                  </button>
                </div>
              </div>
            </div>
          </div>
          {loading ? (
            <div className="orders-empty">Chargement...</div>
          ) : view === "kanban" ? (
            <div className="cod-kanban">
              {stages.map((stage) => {
                const rows = pagedFiltered.filter(stage.match),
                  ca = rows.reduce((n: any, o: any) => n + Number(o.total || 0), 0);
                return (
                  <section className="kanban-col" key={stage.id}>
                    <header>
                      <div>
                        <b>{stage.label}</b>
                        <span>{rows.length}</span>
                      </div>
                      <small>{ca.toLocaleString("fr-MA")} MAD</small>
                    </header>
                    <div className="kanban-list">
                      {rows.map((o) => (
                        <article className="kanban-card" key={o.id} onClick={() => openDetails(o)}>
                          <div>
                            <b>{o.lead?.full_name || "Client"}</b>
                            <small>
                              {o.order_number} ·{" "}
                              {new Date(o.created_at).toLocaleDateString("fr-MA", { timeZone: "Africa/Casablanca" })}{" "}
                              {new Date(o.created_at).toLocaleTimeString("fr-MA", {
                                hour: "2-digit",
                                minute: "2-digit",
                                timeZone: "Africa/Casablanca",
                              })}
                            </small>
                          </div>
                          <p>
                            {o.product?.name || "Produit"} · {o.quantity || 1}×
                          </p>
                          <div>
                            <span>{o.lead?.city_name || "—"}</span>
                            <strong>
                              {Number(o.total || 0).toLocaleString("fr-MA")} {o.currency}
                            </strong>
                          </div>
                          <select
                            value={o.lead?.status || "NEW"}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => syncLeadAndShipment(o, e.target.value)}
                          >
                            <option value="NEW">Nouveau</option>
                            <option value="CONTACTED">À appeler</option>
                            <option value="CONFIRMED">Confirmé</option>
                            <option value="NO_ANSWER">Pas de réponse</option>
                            <option value="CALL_BACK">Rappeler</option>
                            <option value="CANCELLED">Annulé</option>
                            <option value="SHIPPED">Expédié</option>
                            <option value="DELIVERED">Livré</option>
                            <option value="RETURNED">Retourné</option>
                          </select>
                        </article>
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          ) : filtered.length ? (
            <div className="orders-table-wrap">
              <table className="orders-table">
                <thead>
                  <tr>
                    <th>✓</th>
                    <th>Commande</th>
                    <th>Date / Heure</th>
                    <th>Client</th>
                    <th>Téléphone</th>
                    <th>Ville</th>
                    <th>Ville Ozon</th>
                    <th>Produit / Landing</th>
                    <th>Qté</th>
                    <th>Total</th>
                    <th>Confirmation</th>
                    <th>Livraison</th>
                    <th>Tracking</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedFiltered.map((o) => (
                    <tr
                      key={o.id}
                      className={operationalAlert(o) ? "order-needs-action " + operationalAlert(o)?.level : ""}
                    >
                      <td className="oc-check">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(o.id)}
                          onChange={(e) =>
                            setSelectedIds((v) =>
                              e.target.checked ? [...new Set([...v, o.id])] : v.filter((id) => id !== o.id),
                            )
                          }
                        />
                      </td>
                      <td className="order-number-cell oc-num">
                        {o.product?.images?.[0] ? (
                          <img className="order-product-thumb" src={o.product.images[0]} alt="" />
                        ) : (
                          <span className="order-product-thumb placeholder">PR</span>
                        )}
                        <div>
                          <b>{o.order_number}</b>
                          {operationalAlert(o) && (
                            <small className={"order-alert " + operationalAlert(o)?.level}>
                              ⚠ {operationalAlert(o)?.label}
                            </small>
                          )}
                        </div>
                      </td>
                      <td className="oc-date">
                        <b>{new Date(o.created_at).toLocaleDateString("fr-MA", { timeZone: "Africa/Casablanca" })}</b>
                        <small>
                          {new Date(o.created_at).toLocaleTimeString("fr-MA", {
                            hour: "2-digit",
                            minute: "2-digit",
                            timeZone: "Africa/Casablanca",
                          })}
                        </small>
                      </td>
                      <td className="oc-client">
                        {o.lead?.full_name || "—"}
                        {o.risk && (
                          <small className={"order-risk " + o.risk.level} title={o.risk.detail}>
                            {o.risk.label}
                          </small>
                        )}
                      </td>
                      <td className="oc-phone">
                        {o.lead?.phone_raw ? (
                          <a className="order-call" href={"tel:" + o.lead.phone_raw.replace(/[^\d+]/g, "")}>
                            {o.lead.phone_raw}
                          </a>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="oc-city">{o.lead?.city_name || "—"}</td>
                      <td className="oc-ozon">
                        {ozonCities.length && !o.tracking_number ? (
                          <div style={{ minWidth: 190 }}>
                            <input
                              list={"ozon-city-" + o.id}
                              placeholder="🔎 Rechercher ville Ozon..."
                              value={citySearch[o.id] ?? o.carrier_city_name ?? ""}
                              onChange={(e) => {
                                const name = e.target.value;
                                setCitySearch((v) => ({ ...v, [o.id]: name }));
                                const city = ozonCities.find(
                                  (x: any) =>
                                    String(x.name ?? x.NAME ?? x.CITY_NAME ?? x.city_name ?? "").toLowerCase() ===
                                    name.trim().toLowerCase(),
                                );
                                if (city) {
                                  const id = String(city.id ?? city.ID ?? city.CITY_ID ?? city.city_id ?? "");
                                  saveOzonCity(o, id);
                                }
                              }}
                            />
                            <datalist id={"ozon-city-" + o.id}>
                              {ozonCities.map((city: any, i: number) => {
                                const id = city.id ?? city.ID ?? city.CITY_ID ?? city.city_id,
                                  name = city.name ?? city.NAME ?? city.CITY_NAME ?? city.city_name ?? id;
                                return <option key={String(id ?? i)} value={String(name)} />;
                              })}
                            </datalist>
                            {o.carrier_city_id ? (
                              <small>✓ {o.carrier_city_name || "Ville Ozon sélectionnée"}</small>
                            ) : (
                              <small>Choisis une ville proposée</small>
                            )}
                          </div>
                        ) : (
                          <small>{o.carrier_city_name || "—"}</small>
                        )}
                      </td>
                      <td className="order-product oc-product">
                        <b>{o.product?.name || "Produit"}</b>
                        <small>
                          {o.landing?.name ||
                            (o.store ? (o.store.sourcing ? "Site Derb Omar · " : "Boutique · ") + o.store.name : "—")}
                        </small>
                      </td>
                      <td className="oc-qty">×{o.quantity || 1}</td>
                      <td className="oc-total">
                        <b>
                          {o.total} {o.currency}
                        </b>
                        {Number(o.shipping_price) > 0 && <small> + livraison {o.shipping_price}</small>}
                      </td>
                      <td className="oc-conf" data-label="Confirmation">
                        <select
                          className={
                            "order-select confirmation-status status-" + String(o.lead?.status || "NEW").toLowerCase()
                          }
                          value={o.lead?.status || "NEW"}
                          onChange={(e) => leadStatus(o, e.target.value)}
                        >
                          <option value="NEW">Nouvelle</option>
                          <option value="CONTACTED">À appeler</option>
                          <option value="CONFIRMED">Confirmée</option>
                          <option value="NO_ANSWER">Pas de réponse</option>
                          <option value="CALL_BACK">Rappeler</option>
                          <option value="CANCELLED">Annulée</option>
                        </select>
                        {(Number(o.lead?.call_attempts) > 0 || o.lead?.callback_at) && (
                          <small className="order-calls">
                            {Number(o.lead?.call_attempts) > 0 &&
                              `📞 ${o.lead.call_attempts} appel${o.lead.call_attempts > 1 ? "s" : ""}`}
                            {o.lead?.callback_at &&
                              ` · rappel ${new Date(o.lead.callback_at).toLocaleString("fr-MA", {
                                timeZone: "Africa/Casablanca",
                                day: "2-digit",
                                month: "2-digit",
                                hour: "2-digit",
                                minute: "2-digit",
                              })}`}
                          </small>
                        )}
                        {ownerUI && (
                          <small className="order-agent">
                            {o.agent ? "👤 " + o.agent.name : team.length ? "Non attribuée" : ""}
                          </small>
                        )}
                      </td>
                      <td className="oc-deliv" data-label="Livraison">
                        <select
                          className={
                            "order-select delivery-status status-" +
                            String(o.shipment_status || "PENDING").toLowerCase()
                          }
                          value={o.shipment_status || "PENDING"}
                          onChange={(e) => status(o, e.target.value)}
                        >
                          <option value="PENDING">
                            {o.tracking_number ? "Envoyée / attente ramassage" : "Non envoyée"}
                          </option>
                          <option value="PICKED_UP">Ramassée</option>
                          <option value="IN_TRANSIT">En transit</option>
                          <option value="OUT_FOR_DELIVERY">En livraison</option>
                          <option value="DELIVERED">Livrée</option>
                          <option value="FAILED">Échec livraison</option>
                          <option value="RETURNING">Retour en cours</option>
                          <option value="RETURNED">Retournée</option>
                          <option value="CANCELLED">Annulée</option>
                        </select>
                      </td>
                      <td className="order-tracking oc-track">
                        {o.tracking_number ? (
                          <>
                            <button
                              className="tracking-code"
                              title="Copier le tracking"
                              onClick={() => navigator.clipboard.writeText(o.tracking_number)}
                            >
                              {o.tracking_number}
                            </button>
                            {o.delivery_company?.code === "OZON_EXPRESS" && (
                              <button
                                className="tracking-sync"
                                title="Synchroniser Ozon"
                                disabled={ozonBusy}
                                onClick={() => syncTracking(o)}
                              >
                                ↻
                              </button>
                            )}
                          </>
                        ) : (
                          <small>—</small>
                        )}
                      </td>
                      <td className="oc-actions">
                        <details className="order-action-menu">
                          <summary>Actions ▾</summary>
                          <div className="order-action-list">
                            <button onClick={() => openDetails(o)}>Détails</button>
                            {ownerUI && o.lead?.status === "CONFIRMED" && !o.tracking_number && (
                              <button className="primary" disabled={ozonBusy} onClick={() => sendToOzon(o)}>
                                {ozonBusy ? "Envoi..." : "🚚 Envoyer Ozon"}
                              </button>
                            )}
                            {o.lead?.phone_e164 && (
                              <a href={confirmLink(o)} target="_blank" rel="noreferrer">
                                WhatsApp : confirmer
                              </a>
                            )}
                            {o.lead?.phone_e164 && ownerUI && (
                              <button onClick={() => toggleBlock(o)}>
                                {o.risk?.level === "blocked" ? "Débloquer le numéro" : "Bloquer le numéro"}
                              </button>
                            )}
                            {ownerUI && (
                              <button className="order-delete" onClick={() => remove(o)}>
                                Supprimer
                              </button>
                            )}
                          </div>
                        </details>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="orders-empty">Aucune commande trouvée.</div>
          )}
          <div className="orders-pagination">
            <button type="button" disabled={safePage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              ← Précédent
            </button>
            <span>
              Page {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages && !hasMoreOrders}
              onClick={async () => {
                if (safePage < totalPages) return setPage((p) => p + 1);
                if (hasMoreOrders) {
                  await loadMoreOrders();
                  setPage((p) => p + 1);
                }
              }}
            >
              Suivant →
            </button>
            {hasMoreOrders && <small>Plus de commandes disponibles</small>}
          </div>
        </div>
        {manualOpen && (
          <div className="order-modal-backdrop">
            <div className="order-modal">
              <button className="order-modal-close" onClick={() => setManualOpen(false)}>
                ×
              </button>
              <h2>Ajouter une commande</h2>
              <label>
                Type
                <select
                  value={manualForm.mode}
                  onChange={(e) => setManualForm({ ...manualForm, mode: e.target.value })}
                >
                  <option value="manual">Manuelle</option>
                  <option value="ozon">Ozon existante</option>
                </select>
              </label>
              <label>
                Nom
                <input
                  value={manualForm.name}
                  onChange={(e) => setManualForm({ ...manualForm, name: e.target.value })}
                />
              </label>
              <label>
                Téléphone
                <input
                  value={manualForm.phone}
                  onChange={(e) => setManualForm({ ...manualForm, phone: e.target.value })}
                />
              </label>
              <label>
                Ville
                <input
                  value={manualForm.city}
                  onChange={(e) => setManualForm({ ...manualForm, city: e.target.value })}
                />
              </label>
              <label>
                Adresse
                <textarea
                  value={manualForm.address}
                  onChange={(e) => setManualForm({ ...manualForm, address: e.target.value })}
                />
              </label>
              <label>
                Quantité
                <input
                  type="number"
                  value={manualForm.quantity}
                  onChange={(e) => setManualForm({ ...manualForm, quantity: Number(e.target.value) })}
                />
              </label>
              <label>
                Prix MAD
                <input
                  type="number"
                  value={manualForm.unit_price}
                  onChange={(e) => setManualForm({ ...manualForm, unit_price: Number(e.target.value) })}
                />
              </label>
              {manualForm.mode === "ozon" && (
                <label>
                  Tracking Ozon
                  <input
                    value={manualForm.tracking_number}
                    onChange={(e) => setManualForm({ ...manualForm, tracking_number: e.target.value })}
                  />
                </label>
              )}
              <label>
                Notes
                <textarea
                  value={manualForm.notes}
                  onChange={(e) => setManualForm({ ...manualForm, notes: e.target.value })}
                />
              </label>
              <button onClick={createManual} disabled={manualBusy}>
                {manualBusy ? "Création..." : "Créer"}
              </button>
            </div>
          </div>
        )}
        {selected && (
          <div className="order-modal-backdrop" onClick={() => setSelected(null)}>
            <div className="order-modal" onClick={(e) => e.stopPropagation()}>
              <button
                className="order-modal-close"
                onClick={() => {
                  setSelected(null);
                  setEditingClient(false);
                }}
              >
                ×
              </button>
              <h2>{selected.order_number}</h2>
              <p className="order-created-at">
                Commande du{" "}
                {new Date(selected.created_at).toLocaleDateString("fr-MA", {
                  dateStyle: "long",
                  timeZone: "Africa/Casablanca",
                })}{" "}
                à{" "}
                {new Date(selected.created_at).toLocaleTimeString("fr-MA", {
                  hour: "2-digit",
                  minute: "2-digit",
                  timeZone: "Africa/Casablanca",
                })}
              </p>
              <div className="client-detail-head">
                <p>
                  <b>{selected.lead?.full_name || "Client"}</b> · {selected.lead?.phone_raw || "—"} ·{" "}
                  {selected.lead?.city_name || "—"}
                </p>
                <button onClick={() => startClientEdit(selected)}>✎ Modifier client</button>
              </div>
              {selected.risk && (
                <div className={"order-risk-panel " + selected.risk.level}>
                  <b>{selected.risk.label}</b>
                  <span>
                    {selected.risk.detail} · {selected.risk.orders} commande{selected.risk.orders > 1 ? "s" : ""} avec
                    ce numéro, {selected.risk.delivered} livrée{selected.risk.delivered > 1 ? "s" : ""},{" "}
                    {selected.risk.returned} retour{selected.risk.returned > 1 ? "s" : ""}
                  </span>
                  <button onClick={() => toggleBlock(selected)}>
                    {selected.risk.level === "blocked" ? "Débloquer" : "Bloquer ce numéro"}
                  </button>
                </div>
              )}
              {editingClient && (
                <div className="client-edit-form">
                  <label>
                    Nom complet
                    <input
                      value={clientForm.full_name || ""}
                      onChange={(e) => setClientForm({ ...clientForm, full_name: e.target.value })}
                    />
                  </label>
                  <label>
                    Téléphone
                    <input
                      value={clientForm.phone || ""}
                      onChange={(e) => setClientForm({ ...clientForm, phone: e.target.value })}
                    />
                  </label>
                  <label>
                    Ville
                    <input
                      value={clientForm.city_name || ""}
                      onChange={(e) => setClientForm({ ...clientForm, city_name: e.target.value })}
                    />
                  </label>
                  <label>
                    Adresse
                    <textarea
                      value={clientForm.address || ""}
                      onChange={(e) => setClientForm({ ...clientForm, address: e.target.value })}
                    />
                  </label>
                  <div className="client-edit-actions">
                    <button onClick={() => setEditingClient(false)}>Annuler</button>
                    <button className="primary" onClick={() => saveClient(selected)}>
                      Enregistrer
                    </button>
                  </div>
                </div>
              )}
              <div className="order-detail-grid">
                <span>
                  Produit<b>{selected.product?.name || "—"}</b>
                </span>
                <span>
                  Landing<b>{selected.landing?.name || "—"}</b>
                </span>
                <span>
                  Quantité<b>{selected.quantity || 1}</b>
                </span>
                <span>
                  Total
                  <b>
                    {selected.total} {selected.currency}
                  </b>
                </span>
              </div>
              <label>
                Statut commercial
                <select
                  value={selected.lead?.status || "NEW"}
                  onChange={(e) => syncLeadAndShipment(selected, e.target.value)}
                >
                  <option value="NEW">Nouveau</option>
                  <option value="CONTACTED">Contacté</option>
                  <option value="CONFIRMED">Confirmé</option>
                  <option value="NO_ANSWER">Pas de réponse</option>
                  <option value="CALL_BACK">Rappeler</option>
                  <option value="CANCELLED">Annulée</option>
                </select>
              </label>
              <div className="shipping-box">
                <h3>🚚 Livraison COD</h3>
                <label>
                  Société de livraison
                  <select
                    value={shippingForm.delivery_company_id || ""}
                    onChange={(e) => setShippingForm({ ...shippingForm, delivery_company_id: e.target.value })}
                  >
                    <option value="">Choisir un transporteur</option>
                    {carriers.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Numéro de suivi
                  <input
                    value={shippingForm.tracking_number || ""}
                    onChange={(e) => setShippingForm({ ...shippingForm, tracking_number: e.target.value })}
                    placeholder="Ex: OZ123456"
                  />
                </label>
                <label>
                  Statut livraison
                  <select
                    value={shippingForm.shipment_status || "PENDING"}
                    onChange={(e) => setShippingForm({ ...shippingForm, shipment_status: e.target.value })}
                  >
                    <option value="PENDING">En attente</option>
                    <option value="PICKED_UP">Ramassée</option>
                    <option value="IN_TRANSIT">En transit</option>
                    <option value="OUT_FOR_DELIVERY">En livraison</option>
                    <option value="DELIVERED">Livrée</option>
                    <option value="FAILED">Échec</option>
                    <option value="RETURNING">Retour en cours</option>
                    <option value="RETURNED">Retournée</option>
                    <option value="CANCELLED">Annulée</option>
                  </select>
                </label>
                <button onClick={() => saveShipping(selected)}>Enregistrer livraison</button>
                {carriers.some((a) => a.code === "OZON_EXPRESS") && !selected.tracking_number && (
                  <div className="ozon-send">
                    <h4>Ozon Express</h4>
                    <p>
                      <b>Ville client :</b> {selected.lead?.city_name || "—"}
                    </p>
                    <button
                      onClick={() => {
                        const oz = carriers.find((a) => a.code === "OZON_EXPRESS");
                        if (oz) loadOzonCities(oz.id);
                      }}
                      disabled={ozonBusy}
                    >
                      {ozonBusy ? "Chargement..." : "Charger / actualiser les villes Ozon"}
                    </button>
                    {ozonCities.length > 0 && (
                      <>
                        <label>
                          Ville exacte Ozon *
                          <input
                            list="ozon-city-list"
                            placeholder="Tape le nom exact..."
                            value={ozonForm.city_name || ""}
                            onChange={(e) => {
                              const name = e.target.value,
                                city = ozonCities.find(
                                  (x: any) => String(x.name ?? x.NAME ?? x.CITY_NAME ?? x.city_name ?? "") === name,
                                ),
                                id = city ? (city.id ?? city.ID ?? city.CITY_ID ?? city.city_id) : "";
                              setOzonForm({ ...ozonForm, city_name: name, city_id: String(id || "") });
                            }}
                          />
                          <datalist id="ozon-city-list">
                            {ozonCities.map((city: any, i: number) => {
                              const id = city.id ?? city.ID ?? city.CITY_ID ?? city.city_id,
                                name =
                                  city.name ?? city.NAME ?? city.CITY_NAME ?? city.city_name ?? String(id || "Ville");
                              return <option key={String(id ?? i)} value={String(name)} />;
                            })}
                          </datalist>
                          <small>
                            {ozonForm.city_id
                              ? "Ville Ozon validée ✓"
                              : "Choisis une ville proposée dans la liste Ozon."}
                          </small>
                        </label>
                        <label>
                          Type
                          <select
                            value={ozonForm.parcel_stock}
                            onChange={(e) => setOzonForm({ ...ozonForm, parcel_stock: Number(e.target.value) })}
                          >
                            <option value={1}>Stock</option>
                            <option value={0}>Ramassage</option>
                          </select>
                        </label>
                        <label>
                          Ouverture
                          <select
                            value={ozonForm.parcel_open}
                            onChange={(e) => setOzonForm({ ...ozonForm, parcel_open: Number(e.target.value) })}
                          >
                            <option value={1}>Ouvrir le colis</option>
                            <option value={2}>Ne pas ouvrir</option>
                          </select>
                        </label>
                        <label>
                          Fragile
                          <select
                            value={ozonForm.parcel_fragile}
                            onChange={(e) => setOzonForm({ ...ozonForm, parcel_fragile: Number(e.target.value) })}
                          >
                            <option value={0}>Non</option>
                            <option value={1}>Oui</option>
                          </select>
                        </label>
                        <label>
                          Note Ozon
                          <input
                            value={ozonForm.note}
                            onChange={(e) => setOzonForm({ ...ozonForm, note: e.target.value })}
                            placeholder="Ex: Appeler avant livraison"
                          />
                        </label>
                        <button onClick={() => sendToOzon(selected)} disabled={ozonBusy}>
                          {ozonBusy ? "Envoi..." : "🚀 Envoyer à Ozon"}
                        </button>
                      </>
                    )}
                  </div>
                )}
                {selected.delivery_company?.code === "OZON_EXPRESS" && selected.tracking_number && (
                  <>
                    <button onClick={() => refreshOzon(selected)} disabled={ozonBusy}>
                      {ozonBusy ? "Synchronisation..." : "↻ Infos colis Ozon"}
                    </button>
                    {ozonInfo && (
                      <div className="ozon-info">
                        <b>Ozon Express</b>
                        <span>Tracking : {ozonInfo["TRACKING-NUMBER"] || selected.tracking_number}</span>
                        <span>Ville : {ozonInfo["CITY_NAME"] || "—"}</span>
                        <span>Destinataire : {ozonInfo.RECEIVER || "—"}</span>
                        <span>Prix : {ozonInfo.PRICE || selected.total} MAD</span>
                      </div>
                    )}
                  </>
                )}
              </div>
              <div className="shipping-box order-history">
                <h3>🕒 Historique complet</h3>
                <div className="history-timeline">
                  <div className="history-event">
                    <i></i>
                    <div>
                      <b>Commande reçue</b>
                      <small>
                        {new Date(selected.created_at).toLocaleString("fr-MA", { timeZone: "Africa/Casablanca" })}
                      </small>
                      <span>Commande {selected.order_number} créée.</span>
                    </div>
                  </div>
                  {orderHistory.map((h: any) => (
                    <div className={"history-event " + (h.status === "ERROR" ? "error" : "")} key={h.id}>
                      <i></i>
                      <div>
                        <b>{historyLabel(h.status)}</b>
                        <small>
                          {new Date(h.created_at).toLocaleString("fr-MA", { timeZone: "Africa/Casablanca" })} ·{" "}
                          {h.source}
                        </small>
                        {h.note && <span>{h.note}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <label>
                Notes client
                <textarea
                  defaultValue={selected.lead?.notes || ""}
                  onBlur={(e) => saveNotes(selected, e.target.value)}
                  placeholder="Ajouter une note sur cette commande..."
                />
              </label>
              {selected.lead?.address && (
                <p>
                  <b>Adresse :</b> {selected.lead.address}
                </p>
              )}
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
