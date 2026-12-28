// Galería privada: pide la lista a la extensión y la muestra en este navegador.
(() => {
  const AD_EVERY_POINTS = 20;
  const POINTS = { image: 1, audio: 1, video: 2 };
  const $ = (id) => document.getElementById(id);
  let connected = false;
  let config = {};
  let signature = "";
  let countdown = null;
  let loadTimer = null;

  const ask = (action, url) => window.postMessage({ source: "mediascope-page", action, url }, location.origin);

  function load(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* sin almacenamiento */ }
  }

  function button(label, className, onClick) {
    const node = document.createElement("button");
    node.type = "button";
    node.textContent = label;
    node.className = className;
    node.addEventListener("click", onClick);
    return node;
  }

  function card(item) {
    const preview = document.createElement("div");
    preview.className = "preview";
    const media = document.createElement(item.kind === "image" ? "img" : item.kind === "audio" ? "audio" : "video");
    if (item.kind === "image") {
      media.alt = item.title;
      media.referrerPolicy = "no-referrer";
    } else {
      media.controls = true;
      media.preload = "metadata";
      if (item.kind === "video" && item.thumbnail) media.poster = item.thumbnail;
    }
    media.addEventListener("error", () => {
      preview.textContent = "This link expired or can't be viewed outside its site.";
    });
    media.src = item.url;
    preview.append(media);

    const title = document.createElement("h2");
    title.textContent = title.title = item.title;

    const actions = document.createElement("div");
    actions.className = "actions";
    actions.append(
      button("Download", "primary", () => ask("download", item.url)),
      button("Delete", "", () => ask("remove", item.url))
    );

    const article = document.createElement("article");
    article.append(preview, title, actions);
    return article;
  }

  // Cada elemento suma puntos una sola vez: foto o audio = 1, video = 2.
  function countPoints(items) {
    const counted = load("ms_counted", []);
    let points = load("ms_points", 0);
    const fresh = items.filter((item) => !counted.includes(item.url));
    if (!fresh.length) return;
    fresh.forEach((item) => { points += POINTS[item.kind] || 1; });
    if (points >= AD_EVERY_POINTS) {
      points %= AD_EVERY_POINTS;
      save("ms_adDue", true);
    }
    save("ms_points", points);
    save("ms_counted", counted.concat(fresh.map((item) => item.url)).slice(-500));
    if (load("ms_adDue", false)) showAd();
  }

  function render(items) {
    $("status").textContent = items.length ? `${items.length} saved` : "Nothing here yet. Use “Send to gallery” in the extension.";
    $("clear").hidden = !items.length;
    const next = items.map((item) => item.url).join("\n");
    if (next !== signature) {
      signature = next;
      $("grid").replaceChildren(...items.map(card));
    }
    countPoints(items);
  }

  // ---------- Anuncios ----------
  function setLink(link, ad) {
    link.hidden = !/^https:\/\//i.test(ad.url || "");
    link.textContent = ad.cta || "Learn more";
    if (!link.hidden) link.href = ad.url;
  }

  function closeAd() {
    clearInterval(countdown);
    clearTimeout(loadTimer);
    countdown = null;
    $("ad-video").pause();
    $("ad").hidden = true;
    save("ms_adDue", false);
  }

  function showAd() {
    const ad = config.video;
    if (!ad?.src || !$("ad").hidden) return;
    $("ad-by").textContent = ad.advertiser || "";
    setLink($("ad-link"), ad);
    $("ad-close").disabled = true;
    $("ad-close").textContent = "Loading…";
    $("ad").hidden = false;
    $("ad-video").muted = true;
    $("ad-sound").textContent = "Unmute";
    $("ad-video").src = ad.src;
    $("ad-video").play().catch(() => {});
    loadTimer = setTimeout(closeAd, 5000); // Si no carga, no atrapa al usuario.
  }

  $("ad-video").addEventListener("playing", () => {
    clearTimeout(loadTimer);
    if (countdown) return;
    let left = 3;
    $("ad-close").textContent = `Close in ${left}`;
    countdown = setInterval(() => {
      left -= 1;
      $("ad-close").textContent = left > 0 ? `Close in ${left}` : "Close ✕";
      if (left <= 0) {
        clearInterval(countdown);
        $("ad-close").disabled = false;
      }
    }, 1000);
  });
  $("ad-video").addEventListener("error", closeAd);
  $("ad-close").addEventListener("click", closeAd);
  $("ad-sound").addEventListener("click", () => {
    $("ad-video").muted = !$("ad-video").muted;
    $("ad-sound").textContent = $("ad-video").muted ? "Unmute" : "Mute";
  });
  $("clear").addEventListener("click", () => {
    if (confirm("Delete everything from your gallery?")) ask("clear");
  });

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.data?.source !== "mediascope-extension") return;
    connected = true;
    const { action, ok, items } = event.data;
    if (action === "changed") ask("list");
    else if (action === "download" && !ok) $("status").textContent = "Download failed";
    else if (items) render(items);
  });

  (async () => {
    try { config = await (await fetch("ads.json", { cache: "no-store" })).json(); } catch { /* sin anuncios */ }
    const banner = config.banner;
    if (banner) {
      $("banner-by").textContent = banner.advertiser || "";
      $("banner-title").textContent = banner.title || "";
      $("banner-text").textContent = banner.text || "";
      setLink($("banner-link"), banner);
      $("banner").hidden = false;
    }
    ask("list");
    setTimeout(() => {
      if (!connected) $("status").textContent = "Extension not found. Enable MediaScope and reload this page (F5).";
    }, 3000);
  })();
})();
