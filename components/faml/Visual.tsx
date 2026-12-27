"use client";
import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/faml-client";
import Vision from "./Vision";
import type { Notify } from "./Notifs";

// Slide « Visual board » : l'image du compte, privée, montrée entière dans plusieurs formats.
// Dans un format différent du sien, l'image reste entière et ses bords se prolongent en flou.

type Img = { data: string; width: number; height: number };
type Format = "original" | "paysage" | "portrait" | "carre";
const FORMATS: { key: Format; label: string; w: number; h: number }[] = [
  { key: "original", label: "Original", w: 0, h: 0 },
  { key: "paysage", label: "Paysage", w: 1920, h: 1080 },
  { key: "portrait", label: "Portrait", w: 1080, h: 1920 },
  { key: "carre", label: "Carré", w: 1440, h: 1440 },
];
const load = (src: string) => new Promise<HTMLImageElement>((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = src; });

// Réduit l'image avant l'envoi : 2560 px au plus grand côté, JPEG de bonne qualité.
async function prepare(file: File): Promise<Img> {
  const url = URL.createObjectURL(file);
  try {
    const im = await load(url);
    const k = Math.min(1, 2560 / Math.max(im.naturalWidth, im.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
    const x = c.getContext("2d")!;
    x.fillStyle = "#07090d"; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(im, 0, 0, c.width, c.height);
    return { data: c.toDataURL("image/jpeg", 0.9), width: c.width, height: c.height };
  } finally { URL.revokeObjectURL(url); }
}

// Slide « Visual board » : deux vues, Vision (mots et objectifs) et Visualisation (image).
export default function Visual({ userId, notify }: { userId: string; notify: Notify }) {
  const [vue, setVue] = useState<"vision" | "image">("vision");
  return (
    <>
      <div className="fd-hello fd-space">
        <div><h1>Visual board</h1><p>Ce que tu vises, sous les yeux chaque jour.</p></div>
        <div className="fd-nav" role="group" aria-label="Vue du Visual board">
          {([["vision", "Vision"], ["image", "Visualisation"]] as const).map(([k, l]) => <button key={k} type="button" className={"fd-tab" + (vue === k ? " on" : "")} aria-pressed={vue === k} onClick={() => setVue(k)}>{l}</button>)}
        </div>
      </div>
      {vue === "vision" ? <Vision userId={userId} notify={notify} /> : <Visualisation notify={notify} />}
    </>
  );
}

function Visualisation({ notify }: { notify: Notify }) {
  const [img, setImg] = useState<Img | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [format, setFormat] = useState<Format>("original");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [drag, setDrag] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const full = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    let alive = true;
    api<{ visual: Img | null }>("/api/faml/visual").then((r) => { if (alive) { setImg(r.ok ? r.data?.visual ?? null : null); setFailed(!r.ok); } });
    return () => { alive = false; };
  }, []);

  async function take(f?: File | null) {
    if (!f || busy) return;
    setErr(""); setConfirm(false);
    if (!f.type.startsWith("image/")) return setErr("Choisis une image : JPG, PNG ou WebP.");
    setBusy(true);
    try {
      const next = await prepare(f);
      const r = await api<{ error?: string }>("/api/faml/visual", { method: "PUT", body: JSON.stringify(next) });
      if (!r.ok) setErr(r.data?.error || "Envoi impossible, réessaie.");
      else { setImg(next); setFailed(false); setFormat("original"); notify("Visual board enregistré."); }
    } catch { setErr("Cette image ne peut pas être lue. Essaie en JPG ou PNG."); }
    setBusy(false);
  }

  async function remove() {
    if (!confirm) return setConfirm(true);
    const r = await api("/api/faml/visual", { method: "DELETE" });
    setConfirm(false);
    if (!r.ok) return notify("Suppression impossible, réessaie.");
    setImg(null); notify("Visual board supprimé.");
  }

  async function download() {
    if (!img) return;
    const f = FORMATS.find((x) => x.key === format)!;
    let href = img.data;
    if (f.w) {
      const im = await load(img.data);
      const c = document.createElement("canvas"); c.width = f.w; c.height = f.h;
      const x = c.getContext("2d")!;
      const draw = (k: number) => x.drawImage(im, (f.w - im.width * k) / 2, (f.h - im.height * k) / 2, im.width * k, im.height * k);
      // Flou obtenu par réduction puis agrandissement : identique dans tous les navigateurs.
      const s = document.createElement("canvas"); s.width = Math.round(f.w / 60); s.height = Math.round(f.h / 60);
      const cover = Math.max(s.width / im.width, s.height / im.height);
      s.getContext("2d")!.drawImage(im, (s.width - im.width * cover) / 2, (s.height - im.height * cover) / 2, im.width * cover, im.height * cover);
      x.imageSmoothingQuality = "high"; x.drawImage(s, 0, 0, f.w, f.h);
      x.fillStyle = "rgba(7,9,13,.5)"; x.fillRect(0, 0, f.w, f.h);
      draw(Math.min(f.w / im.width, f.h / im.height));
      href = c.toDataURL("image/jpeg", 0.92);
    }
    const a = document.createElement("a"); a.href = href; a.download = `visual-board-${format}.jpg`; a.click();
  }

  function openFull() { const d = full.current; if (!d) return; d.showModal(); d.requestFullscreen?.().catch(() => { /* l'affichage couvre déjà la fenêtre */ }); }
  function closeFull() { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); full.current?.close(); }
  useEffect(() => {
    const onChange = () => { if (!document.fullscreenElement) full.current?.close(); };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const f = FORMATS.find((x) => x.key === format)!;
  const ratio = img ? (f.w ? f.w / f.h : img.width / img.height) : 1;
  const picker = <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} />;

  return (
    <>
      {picker}
      {img === undefined ? <div className="sk vb-sk" /> : !img ? (
        <button type="button" className={"vb-drop" + (drag ? " on" : "")} disabled={busy} onClick={() => input.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); take(e.dataTransfer.files?.[0]); }}>
          <b>{busy ? "Enregistrement de l'image…" : "Ajouter mon visual board"}</b>
          <span>{failed ? "L'image enregistrée est momentanément indisponible." : "Dépose une image ici ou choisis-la. Elle reste privée, liée à ton compte."}</span>
        </button>
      ) : (
        <>
          <div className="vb-bar">
            <div className="fd-nav" role="group" aria-label="Format d'affichage">
              {FORMATS.map((x) => <button key={x.key} type="button" className={"fd-tab" + (x.key === format ? " on" : "")} aria-pressed={x.key === format} onClick={() => setFormat(x.key)}>{x.label}</button>)}
            </div>
            <div className="vb-act">
              <button type="button" className="f-btn f-primary" onClick={openFull}>Plein écran</button>
              <button type="button" className="f-btn f-ghost" onClick={download}>Télécharger</button>
              <button type="button" className="f-btn f-ghost" disabled={busy} onClick={() => input.current?.click()}>{busy ? "Enregistrement…" : "Remplacer"}</button>
              <button type="button" className="f-link vb-del" onClick={remove} onBlur={() => setConfirm(false)}>{confirm ? "Confirmer la suppression" : "Supprimer"}</button>
            </div>
          </div>
          <div className="vb-stage" style={{ aspectRatio: String(ratio), width: `min(100%, calc(78vh * ${ratio}))` }}>
            {f.w > 0 && <img className="vb-blur" src={img.data} alt="" aria-hidden />}
            <img className="vb-img" src={img.data} alt="Mon visual board" onDoubleClick={openFull} />
          </div>
        </>
      )}
      <p className="fl-msg err" role="alert">{err}</p>
      <dialog ref={full} className="vb-full" aria-label="Visual board en plein écran" onClose={() => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }}>
        {img && <><img className="vb-blur" src={img.data} alt="" aria-hidden /><img className="vb-img" src={img.data} alt="Mon visual board" /></>}
        <button type="button" className="f-icon-btn" aria-label="Fermer" onClick={closeFull}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg></button>
      </dialog>
    </>
  );
}
