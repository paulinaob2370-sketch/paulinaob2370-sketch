// Galería privada: pide la lista a la extensión y la muestra en este navegador.
(() => {
  const AD_VIDEOS = 5;
  const AD_IMAGES = 10;
  const DOWNLOAD_CLICKS = 3;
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
      button("Download", "primary", () => {
      countDownload();
      ask("download", item.url);
    }),
      button("Delete", "", () => ask("remove", item.url))
    );

    const article = document.createElement("article");
    article.append(preview, title, actions);
    return article;
  }

  // Anuncio central: 5 videos, 10 imágenes, o videos e imágenes juntos.
  function checkNewItems(items) {
    const counted = load("ms_counted", []);
    const fresh = items.filter(item => item.url && !counted.includes(item.url));

    if (fresh.length) {
      const pending = load("ms_pending", { video: 0, image: 0 });

      fresh.forEach(item => {
        if (item.kind in pending) pending[item.kind] += 1;
      });

      if (
        pending.video >= AD_VIDEOS ||
        pending.image >= AD_IMAGES ||
        (pending.video > 0 && pending.image > 0)
      ) {
        pending.video = 0;
        pending.image = 0;
        save("ms_adDue", true);
      }

      save("ms_pending", pending);
      save("ms_counted", counted.concat(fresh.map(item => item.url)).slice(-500));
    }

    if (load("ms_adDue", false)) showAd();
  }

  // Cada 3 clics en "Download" se abre el enlace del anunciante.
  function countDownload() {
    const clicks = load("ms_downloads", 0) + 1;
    save("ms_downloads", clicks % DOWNLOAD_CLICKS);

    const url = config.download?.url || "";

    // Debe abrirse dentro del clic para que Chrome no lo bloquee.
    if (clicks >= DOWNLOAD_CLICKS && /^https:\/\//i.test(url)) {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  }

  function render(items) {
    $("status").textContent = items.length ? `${items.length} saved` : "Nothing here yet. Use “Send to gallery” in the extension.";
    $("clear").hidden = !items.length;
    const next = items.map((item) => item.url).join("\n");
    if (next !== signature) {
      signature = next;
      $("grid").replaceChildren(...items.map(card));
    }
    checkNewItems(items);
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

// ---------- Estilo del anuncio central ----------

  const style = document.createElement("style");
  style.textContent = `
    #ad { position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%);
      z-index: 30; width: min(480px, 92vw); padding: 12px; border-radius: 14px;
      background: #fff; box-shadow: 0 0 0 100vmax rgba(3, 25, 38, .85); }
    #ad video { display: block; width: 100%; max-height: 60vh; background: #000; }
    #ad .bar { display: flex; align-items: center; justify-content: space-between;
      gap: 8px; padding: 6px 0; }
  `;
  document.head.append(style);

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
