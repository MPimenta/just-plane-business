// Cloud layer for the Flight Works Performance Dashboard (deployment phases 2-4).
// Built into ../cloud.js with esbuild (see ../README.md). Exposes window.JPBCloud.
// The dashboard keeps working without it: no config = local mode.
import { initializeApp } from "firebase/app";
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signInWithCredential, signInAnonymously,
  onAuthStateChanged, signOut, connectAuthEmulator
} from "firebase/auth";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator,
  doc, getDoc, getDocFromServer, setDoc, updateDoc, deleteDoc, collection, query, orderBy, getDocs,
  onSnapshot, serverTimestamp, runTransaction
} from "firebase/firestore";
import qrcode from "qrcode-generator";

let app, auth, db, user = null, offset = 0;
const userCbs = [];
const CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // no I/O: easy to read on a projector

function init(cfg, opts = {}) {
  if (app) return true;
  if (!cfg || !cfg.apiKey || !cfg.projectId) return false;
  app = initializeApp(cfg);
  auth = getAuth(app);
  const emu = opts.emulator;
  db = initializeFirestore(app, emu ? {} : { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  if (emu) {
    connectAuthEmulator(auth, "http://" + emu.auth, { disableWarnings: true });
    const [h, p] = emu.firestore.split(":");
    connectFirestoreEmulator(db, h, +p);
  }
  onAuthStateChanged(auth, u => { user = u; userCbs.forEach(cb => cb(u)); });
  return true;
}
const ready = () => !!app;
function onUser(cb) { userCbs.push(cb); if (app) cb(user); }
const me = () => user && { uid: user.uid, email: user.email || null, anon: user.isAnonymous };

async function signInGoogle() { return (await signInWithPopup(auth, new GoogleAuthProvider())).user; }
// For automated tests against the Auth emulator only.
async function signInTestFacilitator(email) {
  const cred = GoogleAuthProvider.credential(JSON.stringify({ sub: "test-" + email, email, email_verified: true }));
  return (await signInWithCredential(auth, cred)).user;
}
async function signInGuest() { return user || (await signInAnonymously(auth)).user; }
async function logOut() { await signOut(auth); }

// Every screen measures its offset to the server clock, so all of them show the same round clock.
async function syncClock() {
  const ref = doc(db, "clock", user.uid);
  const t0 = Date.now();
  await setDoc(ref, { t: serverTimestamp() });
  const snap = await getDocFromServer(ref);
  const t1 = Date.now();
  const server = snap.get("t");
  if (server) offset = server.toMillis() - (t0 + t1) / 2;
  return offset;
}
const serverNow = () => Date.now() + offset;
const getOffset = () => offset;

function newCode() { let c = ""; for (let i = 0; i < 4; i++) c += CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)]; return c; }

async function createSession(meta) {
  const sref = doc(collection(db, "sessions"));
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = newCode();
    const cref = doc(db, "codes", code);
    const ok = await runTransaction(db, async tx => {
      const c = await tx.get(cref);
      if (c.exists() && c.get("live")) return false;
      tx.set(cref, { sid: sref.id, live: true });
      tx.set(sref, { ...meta, code, status: "live", owner: user.uid, ownerEmail: user.email || null, createdAt: serverTimestamp() });
      return true;
    });
    if (ok) return { sid: sref.id, code };
  }
  throw new Error("Could not find a free join code. Try again.");
}

async function resolveCode(code) {
  code = String(code || "").trim().toUpperCase();
  if (!/^[A-Z]{4}$/.test(code)) return null;
  const c = await getDoc(doc(db, "codes", code));
  if (!c.exists() || !c.get("live")) return null;
  return { sid: c.get("sid"), code };
}

async function listSessions() {
  const qs = await getDocs(query(collection(db, "sessions"), orderBy("createdAt", "desc")));
  return qs.docs.map(d => ({ sid: d.id, ...plain(d.data()) }));
}

// Deletes a closed session: its planes, its Time Keeper claims, the session and its join code.
// Claims and the code are removed only where firestore.rules allow it; leftovers hold no data.
async function deleteSession(sid, code) {
  const s = await getDoc(doc(db, "sessions", sid));
  if (s.exists() && s.get("status") === "live") throw new Error("Close the session before deleting it.");
  for (const sub of ["cells", "keepers"]) {
    try { const qs = await getDocs(collection(db, "sessions", sid, sub)); await Promise.all(qs.docs.map(d => deleteDoc(d.ref))); }
    catch (e) { if (sub === "cells") throw e; }
  }
  await deleteDoc(doc(db, "sessions", sid));
  if (code) { try { await deleteDoc(doc(db, "codes", code)); } catch (e) { /* older rules: code stays, marked not live */ } }
}

async function setStatus(sid, code, status) {
  await updateDoc(doc(db, "sessions", sid), { status });
  if (code) await setDoc(doc(db, "codes", code), { sid, live: status === "live" });
}

// Firestore Timestamps -> ms, so the page only sees plain data.
function plain(o) {
  if (o && typeof o.toMillis === "function") return o.toMillis();
  if (Array.isArray(o)) return o.map(plain);
  if (o && typeof o === "object") { const r = {}; for (const k in o) r[k] = plain(o[k]); return r; }
  return o;
}

function watchSession(sid, onMeta, onCells, onError) {
  const u1 = onSnapshot(doc(db, "sessions", sid), s => { if (s.exists()) onMeta(plain(s.data())); else onError && onError(new Error("Session not found")); }, onError);
  const u2 = onSnapshot(collection(db, "sessions", sid, "cells"), qs => {
    const changes = qs.docChanges().map(ch => ({ type: ch.type, key: ch.doc.id, data: plain(ch.doc.data()) }));
    onCells(changes, qs.metadata.hasPendingWrites);
  }, onError);
  return () => { u1(); u2(); };
}

async function loadSession(sid) {
  const m = await getDoc(doc(db, "sessions", sid));
  const cs = await getDocs(collection(db, "sessions", sid, "cells"));
  return { meta: plain(m.data()), cells: cs.docs.map(d => ({ key: d.id, data: plain(d.data()) })) };
}

const writeMeta = (sid, patch) => updateDoc(doc(db, "sessions", sid), patch);
const writeCell = (sid, key, data) => setDoc(doc(db, "sessions", sid, "cells", key), { ...data, by: user.uid, at: serverTimestamp() });
const deleteCell = (sid, key) => deleteDoc(doc(db, "sessions", sid, "cells", key));
const claimFactory = (sid, f) => setDoc(doc(db, "sessions", sid, "keepers", user.uid), { f, at: serverTimestamp() });

function qrSvg(text, cell = 6) {
  const q = qrcode(0, "M"); q.addData(text); q.make();
  return q.createSvgTag({ cellSize: cell, margin: 2, scalable: true });
}

window.JPBCloud = {
  init, ready, onUser, me, signInGoogle, signInTestFacilitator, signInGuest, logOut,
  syncClock, serverNow, getOffset, createSession, resolveCode, listSessions, setStatus, deleteSession,
  watchSession, loadSession, writeMeta, writeCell, deleteCell, claimFactory, qrSvg
};
