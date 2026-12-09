import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./App.css";
import App from "./App.jsx";
import { api, hasToken, loginSso, PORTAL } from "./api";

// Masuk dari portal Safety: /sso#tiket=... Tiket dibaca sekali saat halaman dibuka, lalu dihapus dari alamat.
const tiket = location.pathname === "/sso" ? decodeURIComponent(location.hash.match(/tiket=([^&]+)/)?.[1] ?? "") : null;
if (tiket !== null) history.replaceState(null, "", "/");
const masuk = tiket === null ? Promise.resolve()
  : tiket ? loginSso(tiket) : Promise.reject(new Error("Tiket masuk tidak ditemukan. Buka lagi dari Safety."));

function Root() {
  const [me, setMe] = useState(undefined);
  const [error, setError] = useState("");

  useEffect(() => {
    masuk
      .then(() => (hasToken() ? api("/me") : null))
      .then(setMe, (e) => { setError(e.message); setMe(null); });
  }, []);

  if (me === undefined) {
    return <p className="sub" style={{ textAlign: "center", marginTop: 96 }}>{tiket ? "Masuk dari Safety..." : "Memuat..."}</p>;
  }
  if (!me) {
    return (
      <div className="app-shell">
        <main className="container" style={{ maxWidth: 420, marginTop: 64 }}>
          <section className="card">
            <h2>Safety Security</h2>
            <p className="sub" style={{ margin: "8px 0 16px" }}>
              {error || "Silakan login ke Safety dahulu, lalu pilih Safety Security."}
            </p>
            <a className="btn-submit" href={PORTAL} style={{ display: "block", textAlign: "center", textDecoration: "none" }}>
              Buka Safety
            </a>
          </section>
        </main>
      </div>
    );
  }
  return <App me={me} />;
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <Root />
  </StrictMode>
);
